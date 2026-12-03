-- Table service requests: customer QR -> waiter realtime queue.
-- Additive only. No existing order/table rows are changed.

create table if not exists public.service_requests (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  table_id uuid not null references public.restaurant_tables(id) on delete cascade,
  request_type text not null check (request_type in ('WAITER','WATER','CUTLERY','ORDER_HELP','BILL','OTHER')),
  customer_note text,
  status text not null default 'PENDING' check (status in ('PENDING','ACKNOWLEDGED','COMPLETED','CANCELLED')),
  acknowledged_by uuid references auth.users(id) on delete set null,
  acknowledged_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists service_requests_restaurant_status_created_idx
  on public.service_requests (restaurant_id, status, created_at desc);
create index if not exists service_requests_table_created_idx
  on public.service_requests (table_id, created_at desc);
create unique index if not exists service_requests_one_open_per_table_idx
  on public.service_requests (table_id)
  where status in ('PENDING','ACKNOWLEDGED');

alter table public.service_requests enable row level security;
revoke all on public.service_requests from anon, authenticated;
grant select, update on public.service_requests to authenticated;

drop policy if exists service_requests_staff_select on public.service_requests;
create policy service_requests_staff_select
  on public.service_requests for select to authenticated
  using (private.has_restaurant_role(
    restaurant_id,
    array['OWNER','ADMIN','MANAGER','WAITER']::public.staff_role[]
  ));

drop policy if exists service_requests_staff_update on public.service_requests;
create policy service_requests_staff_update
  on public.service_requests for update to authenticated
  using (private.has_restaurant_role(
    restaurant_id,
    array['OWNER','ADMIN','MANAGER','WAITER']::public.staff_role[]
  ))
  with check (private.has_restaurant_role(
    restaurant_id,
    array['OWNER','ADMIN','MANAGER','WAITER']::public.staff_role[]
  ));


create or replace function private.guard_service_request_update()
returns trigger
language plpgsql
set search_path = pg_catalog
as $function$
begin
  if new.id is distinct from old.id
    or new.restaurant_id is distinct from old.restaurant_id
    or new.table_id is distinct from old.table_id
    or new.request_type is distinct from old.request_type
    or new.customer_note is distinct from old.customer_note
    or new.created_at is distinct from old.created_at then
    raise exception 'Service request details cannot be changed';
  end if;
  if not (
    (old.status='PENDING' and new.status='ACKNOWLEDGED')
    or (old.status='ACKNOWLEDGED' and new.status='COMPLETED')
  ) then
    raise exception 'Invalid service request status transition';
  end if;
  if new.status='ACKNOWLEDGED' and (new.acknowledged_by is null or new.acknowledged_at is null) then
    raise exception 'Acknowledgement details are required';
  end if;
  if new.status='COMPLETED' and new.completed_at is null then
    raise exception 'Completion time is required';
  end if;
  return new;
end;
$function$;

revoke all on function private.guard_service_request_update() from public, anon, authenticated;
drop trigger if exists service_requests_guard_update on public.service_requests;
create trigger service_requests_guard_update
before update on public.service_requests
for each row execute function private.guard_service_request_update();

create or replace function public.create_table_service_request(
  p_slug text,
  p_table_id uuid,
  p_qr_token text,
  p_request_type text,
  p_customer_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  v_restaurant public.restaurants%rowtype;
  v_table public.restaurant_tables%rowtype;
  v_request public.service_requests%rowtype;
  v_type text := upper(coalesce(p_request_type,''));
  v_note text := nullif(left(trim(coalesce(p_customer_note,'')),240),'');
begin
  if p_slug is null or p_table_id is null or p_qr_token is null or length(p_qr_token)<32 then
    raise exception 'Invalid table QR code';
  end if;
  if v_type not in ('WAITER','WATER','CUTLERY','ORDER_HELP','BILL','OTHER') then
    raise exception 'Invalid service request';
  end if;

  select r.* into v_restaurant
  from public.restaurants r
  where r.slug=lower(trim(p_slug)) and r.status='ACTIVE';
  if not found then raise exception 'Restaurant is unavailable'; end if;

  select t.* into v_table
  from public.restaurant_tables t
  join public.qr_codes q on q.table_id=t.id and q.restaurant_id=t.restaurant_id
  where t.id=p_table_id and t.restaurant_id=v_restaurant.id
    and q.active=true
    and q.token_hash=encode(extensions.digest(convert_to(p_qr_token,'UTF8'),'sha256'),'hex');
  if not found then raise exception 'This table QR code is invalid or has been deactivated'; end if;
  if v_table.status='CLEANING' then raise exception 'This table is being cleaned and cannot request service'; end if;

  -- Reuse an open request rather than generating repeated alerts for the same table.
  select sr.* into v_request
  from public.service_requests sr
  where sr.table_id=v_table.id and sr.status in ('PENDING','ACKNOWLEDGED')
  order by sr.created_at desc limit 1;
  if found then
    return jsonb_build_object('id',v_request.id,'status',v_request.status,'request_type',v_request.request_type,'existing',true);
  end if;

  -- A short cooldown also prevents repeated alert spam after a waiter closes a request.
  select sr.* into v_request
  from public.service_requests sr
  where sr.table_id=v_table.id and sr.created_at>now()-interval '45 seconds'
  order by sr.created_at desc limit 1;
  if found then
    raise exception 'Please wait a moment before sending another request.';
  end if;

  insert into public.service_requests(restaurant_id,table_id,request_type,customer_note)
  values(v_restaurant.id,v_table.id,v_type,v_note)
  on conflict (table_id) where status in ('PENDING','ACKNOWLEDGED') do nothing
  returning * into v_request;

  if not found then
    select sr.* into v_request from public.service_requests sr
    where sr.table_id=v_table.id and sr.status in ('PENDING','ACKNOWLEDGED')
    order by sr.created_at desc limit 1;
  end if;

  return jsonb_build_object('id',v_request.id,'status',v_request.status,'request_type',v_request.request_type,'existing',false);
end;
$function$;


create or replace function public.get_table_service_request_status(
  p_slug text,
  p_table_id uuid,
  p_qr_token text,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  v_restaurant_id uuid;
  v_status text;
  v_type text;
begin
  if p_slug is null or p_table_id is null or p_qr_token is null or length(p_qr_token)<32 or p_request_id is null then
    raise exception 'Invalid table service request';
  end if;
  select r.id into v_restaurant_id
  from public.restaurants r
  where r.slug=lower(trim(p_slug)) and r.status='ACTIVE';
  if not found then raise exception 'Restaurant is unavailable'; end if;
  if not exists (
    select 1 from public.qr_codes q
    where q.table_id=p_table_id and q.restaurant_id=v_restaurant_id and q.active=true
      and q.token_hash=encode(extensions.digest(convert_to(p_qr_token,'UTF8'),'sha256'),'hex')
  ) then raise exception 'Invalid table QR code'; end if;
  select sr.status,sr.request_type into v_status,v_type
  from public.service_requests sr
  where sr.id=p_request_id and sr.restaurant_id=v_restaurant_id and sr.table_id=p_table_id;
  if not found then raise exception 'Service request not found'; end if;
  return jsonb_build_object('status',v_status,'request_type',v_type);
end;
$function$;

revoke all on function public.create_table_service_request(text,uuid,text,text,text) from public;
grant execute on function public.create_table_service_request(text,uuid,text,text,text) to anon, authenticated;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname='supabase_realtime' and schemaname='public' and tablename='service_requests'
  ) then
    alter publication supabase_realtime add table public.service_requests;
  end if;
end $$;

revoke all on function public.get_table_service_request_status(text,uuid,text,uuid) from public;
grant execute on function public.get_table_service_request_status(text,uuid,text,uuid) to anon, authenticated;
