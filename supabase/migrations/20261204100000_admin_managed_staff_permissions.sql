-- Admin-managed per-member permissions for staff workspaces.
-- Prepared for review; do not apply to production without explicit approval.
alter table public.memberships add column if not exists permissions jsonb not null default '{}'::jsonb;
alter table public.memberships add constraint memberships_permissions_object check (jsonb_typeof(permissions) = 'object');

create or replace function public.restaurant_update_staff_access(p_restaurant_id uuid,p_membership_id uuid,p_role public.staff_role,p_permissions jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog
as $function$
declare v_user_id uuid := auth.uid(); v_updated uuid;
begin
 if v_user_id is null then raise exception 'Please sign in'; end if;
 if p_permissions is null or jsonb_typeof(p_permissions) <> 'object' then raise exception 'Invalid permissions'; end if;
 if exists(select 1 from jsonb_each(p_permissions) e where e.key not in ('dashboard','orders','kitchen','pos','payments','tables','service_requests','menu','qr','takeaway','reports','visitors','settings') or jsonb_typeof(e.value) <> 'boolean') then raise exception 'Invalid permission key or value'; end if;
 if p_role not in ('MANAGER','CASHIER','CHEF','WAITER') then raise exception 'Invalid staff role'; end if;
 if not exists(select 1 from public.memberships m where m.restaurant_id=p_restaurant_id and m.user_id=v_user_id and m.status::text='ACTIVE' and m.role::text in ('OWNER','ADMIN')) then raise exception 'Only an owner or administrator can manage staff access'; end if;
 update public.memberships set role=p_role,permissions=p_permissions where id=p_membership_id and restaurant_id=p_restaurant_id and role::text in ('MANAGER','CASHIER','CHEF','WAITER') returning id into v_updated;
 if v_updated is null then raise exception 'Staff account not found'; end if;
 return jsonb_build_object('success',true,'membership_id',v_updated);
end $function$;
revoke all on function public.restaurant_update_staff_access(uuid,uuid,public.staff_role,jsonb) from public,anon;
grant execute on function public.restaurant_update_staff_access(uuid,uuid,public.staff_role,jsonb) to authenticated;

create or replace function public.mark_order_payment_received(p_order_id uuid,p_method public.payment_method)
returns jsonb language plpgsql security definer set search_path to 'pg_catalog'
as $function$
declare v_order public.orders%rowtype; v_user_id uuid; v_payment_id uuid;
begin
 v_user_id:=auth.uid(); if v_user_id is null then raise exception 'Please sign in'; end if;
 select * into v_order from public.orders where id=p_order_id; if not found then raise exception 'Order not found'; end if;
 if not exists(
  select 1 from public.memberships m
  where m.restaurant_id=v_order.restaurant_id and m.user_id=v_user_id and m.status::text='ACTIVE'
   and (
    m.role::text in ('OWNER','ADMIN')
    or (
     coalesce((m.permissions->>'payments')::boolean,m.role::text in ('MANAGER','CASHIER','WAITER'))
     and (m.role::text<>'WAITER' or (v_order.order_type::text='DINE_IN' and v_order.table_id is not null))
    )
   )
 ) then raise exception 'You do not have permission to confirm payments'; end if;
 if v_order.status::text='CANCELLED' then raise exception 'Cancelled orders cannot be paid'; end if;
 select id into v_payment_id from public.payments where order_id=v_order.id and restaurant_id=v_order.restaurant_id and status='SUCCEEDED' limit 1;
 if v_payment_id is null then
  insert into public.payments(restaurant_id,order_id,method,status,amount,currency,provider_reference,idempotency_key,verified_at)
  select v_order.restaurant_id,v_order.id,p_method,'SUCCEEDED',v_order.total,r.currency,'MANUAL-'||upper(substr(replace(v_order.id::text,'-',''),1,16)),'manual:'||v_order.id::text,now()
  from public.restaurants r where r.id=v_order.restaurant_id
  on conflict(idempotency_key) do update set status='SUCCEEDED',method=excluded.method,amount=excluded.amount,verified_at=now() returning id into v_payment_id;
 end if;
 return jsonb_build_object('success',true,'payment_id',v_payment_id);
end $function$;
revoke all on function public.mark_order_payment_received(uuid,public.payment_method) from public,anon;
grant execute on function public.mark_order_payment_received(uuid,public.payment_method) to authenticated;
