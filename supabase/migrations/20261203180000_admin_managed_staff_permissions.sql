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
 if exists(select 1 from jsonb_each(p_permissions) e where e.key not in ('dashboard','orders','all_orders','kitchen','pos','payments','tables','service_requests','menu','qr','takeaway','reports','visitors','settings') or jsonb_typeof(e.value) <> 'boolean') then raise exception 'Invalid permission key or value'; end if;
 if p_role not in ('MANAGER','CASHIER','CHEF','WAITER') then raise exception 'Invalid staff role'; end if;
 if not exists(select 1 from public.memberships m where m.restaurant_id=p_restaurant_id and m.user_id=v_user_id and m.status::text='ACTIVE' and m.role::text in ('OWNER','ADMIN')) then raise exception 'Only an owner or administrator can manage staff access'; end if;
 update public.memberships set role=p_role,permissions=p_permissions where id=p_membership_id and restaurant_id=p_restaurant_id and role::text in ('MANAGER','CASHIER','CHEF','WAITER') returning id into v_updated;
 if v_updated is null then raise exception 'Staff account not found'; end if;
 return jsonb_build_object('success',true,'membership_id',v_updated);
end $function$;
revoke all on function public.restaurant_update_staff_access(uuid,uuid,public.staff_role,jsonb) from public,anon;
grant execute on function public.restaurant_update_staff_access(uuid,uuid,public.staff_role,jsonb) to authenticated;

-- One authoritative permission check shared by pages, server actions and RLS.
create or replace function private.has_restaurant_permission(p_restaurant_id uuid,p_permission text)
returns boolean language sql stable security definer set search_path=pg_catalog
as $permission$
 select exists(
  select 1 from public.memberships m
  where m.restaurant_id=p_restaurant_id and m.user_id=auth.uid() and m.status::text='ACTIVE'
   and (
    m.role::text in ('OWNER','ADMIN')
    or coalesce((m.permissions->>p_permission)::boolean,
     case p_permission
      when 'dashboard' then m.role::text in ('MANAGER','CASHIER','CHEF','WAITER')
      when 'orders' then m.role::text in ('MANAGER','CASHIER','WAITER')
      when 'all_orders' then m.role::text in ('MANAGER','CASHIER')
      when 'kitchen' then m.role::text in ('MANAGER','CHEF')
      when 'pos' then m.role::text in ('MANAGER','CASHIER','WAITER')
      when 'payments' then m.role::text in ('MANAGER','CASHIER','WAITER')
      when 'tables' then m.role::text in ('MANAGER','WAITER')
      when 'service_requests' then m.role::text in ('MANAGER','WAITER')
      when 'menu' then m.role::text='MANAGER'
      when 'qr' then m.role::text='MANAGER'
      when 'takeaway' then m.role::text='MANAGER'
      when 'reports' then m.role::text='MANAGER'
      when 'visitors' then m.role::text='MANAGER'
      when 'settings' then false
      else false
     end)
   )
 );
$permission$;
revoke all on function private.has_restaurant_permission(uuid,text) from public,anon;
grant execute on function private.has_restaurant_permission(uuid,text) to authenticated;

-- Staff can read only the data needed by their assigned tools.
drop policy if exists categories_member_read on public.menu_categories;
create policy categories_member_read on public.menu_categories for select to authenticated
 using (private.has_restaurant_permission(restaurant_id,'menu') or private.has_restaurant_permission(restaurant_id,'pos') or private.has_restaurant_permission(restaurant_id,'dashboard'));
drop policy if exists products_member_read on public.menu_products;
create policy products_member_read on public.menu_products for select to authenticated
 using (private.has_restaurant_permission(restaurant_id,'menu') or private.has_restaurant_permission(restaurant_id,'pos') or private.has_restaurant_permission(restaurant_id,'dashboard'));
drop policy if exists floors_member_read on public.floors;
create policy floors_member_read on public.floors for select to authenticated
 using (private.has_restaurant_permission(restaurant_id,'tables') or private.has_restaurant_permission(restaurant_id,'pos') or private.has_restaurant_permission(restaurant_id,'orders') or private.has_restaurant_permission(restaurant_id,'qr') or private.has_restaurant_permission(restaurant_id,'dashboard'));
drop policy if exists tables_member_read on public.restaurant_tables;
create policy tables_member_read on public.restaurant_tables for select to authenticated
 using (private.has_restaurant_permission(restaurant_id,'tables') or private.has_restaurant_permission(restaurant_id,'pos') or private.has_restaurant_permission(restaurant_id,'orders') or private.has_restaurant_permission(restaurant_id,'qr') or private.has_restaurant_permission(restaurant_id,'dashboard'));
drop policy if exists orders_member_read on public.orders;
create policy orders_member_read on public.orders for select to authenticated
 using (private.has_restaurant_permission(restaurant_id,'dashboard') or private.has_restaurant_permission(restaurant_id,'orders') or private.has_restaurant_permission(restaurant_id,'all_orders') or private.has_restaurant_permission(restaurant_id,'kitchen') or private.has_restaurant_permission(restaurant_id,'payments') or private.has_restaurant_permission(restaurant_id,'reports') or private.has_restaurant_permission(restaurant_id,'visitors') or private.has_restaurant_permission(restaurant_id,'tables') or private.has_restaurant_permission(restaurant_id,'takeaway'));
drop policy if exists payments_admin_read on public.payments;
create policy payments_admin_read on public.payments for select to authenticated
 using (private.has_restaurant_permission(restaurant_id,'payments') or private.has_restaurant_permission(restaurant_id,'reports') or private.has_restaurant_permission(restaurant_id,'visitors') or private.has_restaurant_permission(restaurant_id,'dashboard'));

-- Permission-scoped writes replace broad role-only checks.
drop policy if exists categories_admin_write on public.menu_categories;
create policy categories_admin_write on public.menu_categories for all to authenticated
 using (private.has_restaurant_permission(restaurant_id,'menu'))
 with check (private.has_restaurant_permission(restaurant_id,'menu'));
drop policy if exists products_admin_write on public.menu_products;
create policy products_admin_write on public.menu_products for all to authenticated
 using (private.has_restaurant_permission(restaurant_id,'menu'))
 with check (private.has_restaurant_permission(restaurant_id,'menu'));
drop policy if exists floors_admin_write on public.floors;
create policy floors_admin_write on public.floors for all to authenticated
 using (private.has_restaurant_permission(restaurant_id,'tables'))
 with check (private.has_restaurant_permission(restaurant_id,'tables'));
drop policy if exists tables_admin_write on public.restaurant_tables;
create policy tables_admin_write on public.restaurant_tables for all to authenticated
 using (private.has_restaurant_permission(restaurant_id,'tables'))
 with check (private.has_restaurant_permission(restaurant_id,'tables'));
drop policy if exists qr_admin_access on public.qr_codes;
create policy qr_admin_access on public.qr_codes for all to authenticated
 using (private.has_restaurant_permission(restaurant_id,'qr'))
 with check (private.has_restaurant_permission(restaurant_id,'qr'));
drop policy if exists settings_admin_select on public.restaurant_settings;
create policy settings_admin_select on public.restaurant_settings for select to authenticated
 using (private.has_restaurant_permission(restaurant_id,'settings') or private.has_restaurant_permission(restaurant_id,'pos') or private.has_restaurant_permission(restaurant_id,'reports'));
drop policy if exists settings_admin_write on public.restaurant_settings;
create policy settings_admin_write on public.restaurant_settings for all to authenticated
 using (private.has_restaurant_permission(restaurant_id,'settings'))
 with check (private.has_restaurant_permission(restaurant_id,'settings'));
drop policy if exists orders_staff_update on public.orders;
create policy orders_staff_update on public.orders for update to authenticated
 using (private.has_restaurant_permission(restaurant_id,'orders') or private.has_restaurant_permission(restaurant_id,'kitchen'))
 with check (
  (status in ('COOKING','READY') and private.has_restaurant_permission(restaurant_id,'kitchen'))
  or (status in ('ACCEPTED','SERVED','CANCELLED') and private.has_restaurant_permission(restaurant_id,'orders'))
 );
drop policy if exists service_requests_staff_select on public.service_requests;
create policy service_requests_staff_select on public.service_requests for select to authenticated
 using (private.has_restaurant_permission(restaurant_id,'service_requests') or private.has_restaurant_permission(restaurant_id,'dashboard'));
drop policy if exists service_requests_staff_update on public.service_requests;
create policy service_requests_staff_update on public.service_requests for update to authenticated
 using (private.has_restaurant_permission(restaurant_id,'service_requests'))
 with check (private.has_restaurant_permission(restaurant_id,'service_requests'));


-- Logo uploads follow the same per-staff settings permission.
drop policy if exists "Restaurant members can upload workspace logos" on storage.objects;
create policy "Restaurant members can upload workspace logos" on storage.objects
 for insert to authenticated
 with check (
  bucket_id='restaurant-logos'
  and (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}CREATE OR REPLACE FUNCTION public.create_staff_order(p_restaurant_id uuid, p_order_type text, p_table_id uuid, p_customer_name text, p_customer_phone text, p_notes text, p_delivery_address text, p_delivery_area text, p_delivery_fee numeric, p_discount numeric, p_items jsonb, p_paid boolean, p_payment_method payment_method)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare
  v_user_id uuid;
  v_currency text;
  v_table public.restaurant_tables%rowtype;
  v_product public.menu_products%rowtype;
  v_item jsonb;
  v_qty integer;
  v_count integer := 0;
  v_subtotal numeric(12,2) := 0;
  v_tax numeric(12,2) := 0;
  v_service numeric(12,2) := 0;
  v_delivery numeric(12,2) := 0;
  v_discount numeric(12,2) := 0;
  v_total numeric(12,2) := 0;
  v_tax_rate numeric(7,4) := 0;
  v_service_rate numeric(7,4) := 0;
  v_tax_inclusive boolean := false;
  v_line numeric(12,2);
  v_order_id uuid;
  v_order_number bigint;
  v_token text;
  v_payment_id uuid;
begin
  v_user_id := auth.uid();
  if v_user_id is null then raise exception 'Please sign in to create an order.'; end if;
  if p_restaurant_id is null or not private.has_restaurant_permission(p_restaurant_id,'pos') then
    raise exception 'You do not have permission to create orders in this restaurant.';
  end if;
  if p_order_type not in ('DINE_IN','TAKEAWAY','DELIVERY') then raise exception 'Invalid order type.'; end if;
  if length(trim(coalesce(p_customer_name,''))) < 2 or length(trim(p_customer_name)) > 120 then
    raise exception 'Enter a customer name between 2 and 120 characters.';
  end if;
  if length(trim(coalesce(p_customer_phone,''))) < 7 or length(trim(p_customer_phone)) > 40
     or length(regexp_replace(coalesce(p_customer_phone,''),'[^0-9]','','g')) < 7 then
    raise exception 'Enter a valid customer phone number.';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 30 then
    raise exception 'Add at least one item (maximum 30 lines).';
  end if;
  if p_order_type = 'DINE_IN' and p_table_id is null then raise exception 'Select a dining table.'; end if;
  if p_order_type <> 'DINE_IN' and p_table_id is not null then raise exception 'Only dine-in orders can use a table.'; end if;
  if p_order_type = 'DELIVERY' and length(trim(coalesce(p_delivery_address,''))) < 6 then
    raise exception 'Enter a complete delivery address.';
  end if;
  if coalesce(p_delivery_fee,0) < 0 or coalesce(p_discount,0) < 0 then raise exception 'Fee and discount cannot be negative.'; end if;
  if coalesce(p_paid,false) and (p_payment_method is null or not private.has_restaurant_permission(p_restaurant_id,'payments')) then
    raise exception 'Only authorised cashier staff can record a paid order.';
  end if;
  if coalesce(p_paid,false) and exists(
    select 1 from public.memberships m where m.restaurant_id=p_restaurant_id
     and m.user_id=auth.uid() and m.status::text='ACTIVE' and m.role::text='WAITER'
  ) and (p_order_type<>'DINE_IN' or p_table_id is null) then
    raise exception 'Waiters can only receive payment for dine-in table orders.';
  end if;

  select r.currency into v_currency from public.restaurants r where r.id=p_restaurant_id and r.status in ('ACTIVE','PENDING');
  if not found then raise exception 'Restaurant is unavailable.'; end if;
  select coalesce(s.tax_rate,0), coalesce(s.service_charge_rate,0), coalesce(s.tax_inclusive,false)
    into v_tax_rate, v_service_rate, v_tax_inclusive
    from public.restaurant_settings s where s.restaurant_id=p_restaurant_id;
  v_tax_rate := coalesce(v_tax_rate,0);
  v_service_rate := coalesce(v_service_rate,0);

  if p_order_type = 'DINE_IN' then
    select t.* into v_table from public.restaurant_tables t
      where t.id=p_table_id and t.restaurant_id=p_restaurant_id
        and t.status in ('AVAILABLE','RESERVED')
      for update;
    if not found then raise exception 'Selected table is not available.'; end if;
  end if;

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'quantity')::integer;
    if v_qty < 1 or v_qty > 20 then raise exception 'Item quantity must be between 1 and 20.'; end if;
    select p.* into v_product from public.menu_products p
      join public.menu_categories c on c.id=p.category_id and c.active=true
      where p.id=(v_item->>'product_id')::uuid
        and p.restaurant_id=p_restaurant_id and p.status='ACTIVE';
    if not found then raise exception 'A selected menu item is no longer available.'; end if;
    v_line := round(v_product.base_price * v_qty, 2);
    v_subtotal := v_subtotal + v_line;
    v_count := v_count + 1;
    if v_count > 30 then raise exception 'Too many order lines.'; end if;
  end loop;

  if not v_tax_inclusive then v_tax := round(v_subtotal * v_tax_rate / 100, 2); end if;
  v_service := round(v_subtotal * v_service_rate / 100, 2);
  if p_order_type = 'DELIVERY' then v_delivery := round(coalesce(p_delivery_fee,0),2); end if;
  v_discount := round(coalesce(p_discount,0),2);
  if v_discount > v_subtotal + v_tax + v_service + v_delivery then
    raise exception 'Discount cannot exceed the order amount.';
  end if;
  v_total := v_subtotal + v_tax + v_service + v_delivery - v_discount;
  v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');

  insert into public.orders(
    restaurant_id, table_id, order_number, public_token_hash, status,
    subtotal, tax_amount, service_charge, discount_amount, total, notes,
    customer_name, customer_phone, order_type, delivery_address, delivery_area,
    delivery_fee, order_source
  )
  values(
    p_restaurant_id, p_table_id, nextval('public.restaurant_order_number_seq'),
    encode(extensions.digest(convert_to(v_token,'UTF8'),'sha256'),'hex'), 'NEW',
    v_subtotal, v_tax, v_service, v_discount, v_total,
    nullif(left(trim(coalesce(p_notes,'')),1000),''),
    left(trim(p_customer_name),120), left(trim(p_customer_phone),40),
    p_order_type,
    case when p_order_type='DELIVERY' then left(trim(p_delivery_address),500) else null end,
    case when p_order_type='DELIVERY' then nullif(left(trim(coalesce(p_delivery_area,'')),120),'') else null end,
    v_delivery, 'POS'
  )
  returning id, order_number into v_order_id, v_order_number;

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'quantity')::integer;
    select p.* into v_product from public.menu_products p
      where p.id=(v_item->>'product_id')::uuid and p.restaurant_id=p_restaurant_id and p.status='ACTIVE';
    v_line := round(v_product.base_price * v_qty, 2);
    insert into public.order_items(order_id,product_id,product_name,quantity,unit_price,line_total,special_instructions)
    values(v_order_id,v_product.id,v_product.name,v_qty,v_product.base_price,v_line,
      nullif(left(trim(coalesce(v_item->>'special_instructions','')),300),''));
  end loop;

  if p_order_type='DINE_IN' then
    update public.restaurant_tables set status='OCCUPIED', updated_at=now()
      where id=p_table_id and restaurant_id=p_restaurant_id;
  end if;

  insert into public.order_status_history(order_id,from_status,to_status,actor_user_id,note)
    values(v_order_id,null,'NEW',v_user_id,'Created from POS');

  if coalesce(p_paid,false) then
    insert into public.payments(
      restaurant_id,order_id,method,status,amount,currency,provider_reference,idempotency_key,verified_at
    ) values (
      p_restaurant_id,v_order_id,p_payment_method,'SUCCEEDED',v_total,coalesce(v_currency,'PKR'),
      'POS-'||upper(substr(replace(v_order_id::text,'-',''),1,16)),
      'pos:'||v_order_id::text,now()
    ) returning id into v_payment_id;
  end if;

  return jsonb_build_object(
    'success',true,'order_id',v_order_id,'order_number',v_order_number,
    'subtotal',v_subtotal,'tax',v_tax,'service_charge',v_service,
    'delivery_fee',v_delivery,'discount',v_discount,'total',v_total,
    'payment_received',coalesce(p_paid,false)
  );
end
$function$
;

create or replace function public.mark_order_payment_received(p_order_id uuid,p_method public.payment_method)
returns jsonb language plpgsql security definer set search_path to 'pg_catalog'
as $function$
declare v_order public.orders%rowtype; v_user_id uuid; v_payment_id uuid;
begin
 v_user_id:=auth.uid(); if v_user_id is null then raise exception 'Please sign in'; end if;
 select * into v_order from public.orders where id=p_order_id; if not found then raise exception 'Order not found'; end if;
 if not private.has_restaurant_permission(v_order.restaurant_id,'payments') then
  raise exception 'You do not have permission to confirm payments';
 end if;
 if exists(select 1 from public.memberships m where m.restaurant_id=v_order.restaurant_id and m.user_id=v_user_id and m.role::text='WAITER')
    and (v_order.order_type::text<>'DINE_IN' or v_order.table_id is null) then
  raise exception 'Waiters can only receive payment for dine-in table orders';
 end if;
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

  and exists(
   select 1 from public.memberships m
   where m.restaurant_id::text=(storage.foldername(objects.name))[1]
    and m.user_id=auth.uid() and m.status='ACTIVE'
    and private.has_restaurant_permission(m.restaurant_id,'settings')
  )
 );

-- POS RPC also honors the same permission map instead of fixed role names.
CREATE OR REPLACE FUNCTION public.create_staff_order(p_restaurant_id uuid, p_order_type text, p_table_id uuid, p_customer_name text, p_customer_phone text, p_notes text, p_delivery_address text, p_delivery_area text, p_delivery_fee numeric, p_discount numeric, p_items jsonb, p_paid boolean, p_payment_method payment_method)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare
  v_user_id uuid;
  v_currency text;
  v_table public.restaurant_tables%rowtype;
  v_product public.menu_products%rowtype;
  v_item jsonb;
  v_qty integer;
  v_count integer := 0;
  v_subtotal numeric(12,2) := 0;
  v_tax numeric(12,2) := 0;
  v_service numeric(12,2) := 0;
  v_delivery numeric(12,2) := 0;
  v_discount numeric(12,2) := 0;
  v_total numeric(12,2) := 0;
  v_tax_rate numeric(7,4) := 0;
  v_service_rate numeric(7,4) := 0;
  v_tax_inclusive boolean := false;
  v_line numeric(12,2);
  v_order_id uuid;
  v_order_number bigint;
  v_token text;
  v_payment_id uuid;
begin
  v_user_id := auth.uid();
  if v_user_id is null then raise exception 'Please sign in to create an order.'; end if;
  if p_restaurant_id is null or not private.has_restaurant_permission(p_restaurant_id,'pos') then
    raise exception 'You do not have permission to create orders in this restaurant.';
  end if;
  if p_order_type not in ('DINE_IN','TAKEAWAY','DELIVERY') then raise exception 'Invalid order type.'; end if;
  if length(trim(coalesce(p_customer_name,''))) < 2 or length(trim(p_customer_name)) > 120 then
    raise exception 'Enter a customer name between 2 and 120 characters.';
  end if;
  if length(trim(coalesce(p_customer_phone,''))) < 7 or length(trim(p_customer_phone)) > 40
     or length(regexp_replace(coalesce(p_customer_phone,''),'[^0-9]','','g')) < 7 then
    raise exception 'Enter a valid customer phone number.';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 30 then
    raise exception 'Add at least one item (maximum 30 lines).';
  end if;
  if p_order_type = 'DINE_IN' and p_table_id is null then raise exception 'Select a dining table.'; end if;
  if p_order_type <> 'DINE_IN' and p_table_id is not null then raise exception 'Only dine-in orders can use a table.'; end if;
  if p_order_type = 'DELIVERY' and length(trim(coalesce(p_delivery_address,''))) < 6 then
    raise exception 'Enter a complete delivery address.';
  end if;
  if coalesce(p_delivery_fee,0) < 0 or coalesce(p_discount,0) < 0 then raise exception 'Fee and discount cannot be negative.'; end if;
  if coalesce(p_paid,false) and (p_payment_method is null or not private.has_restaurant_permission(p_restaurant_id,'payments')) then
    raise exception 'Only authorised cashier staff can record a paid order.';
  end if;

  select r.currency into v_currency from public.restaurants r where r.id=p_restaurant_id and r.status in ('ACTIVE','PENDING');
  if not found then raise exception 'Restaurant is unavailable.'; end if;
  select coalesce(s.tax_rate,0), coalesce(s.service_charge_rate,0), coalesce(s.tax_inclusive,false)
    into v_tax_rate, v_service_rate, v_tax_inclusive
    from public.restaurant_settings s where s.restaurant_id=p_restaurant_id;
  v_tax_rate := coalesce(v_tax_rate,0);
  v_service_rate := coalesce(v_service_rate,0);

  if p_order_type = 'DINE_IN' then
    select t.* into v_table from public.restaurant_tables t
      where t.id=p_table_id and t.restaurant_id=p_restaurant_id
        and t.status in ('AVAILABLE','RESERVED')
      for update;
    if not found then raise exception 'Selected table is not available.'; end if;
  end if;

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'quantity')::integer;
    if v_qty < 1 or v_qty > 20 then raise exception 'Item quantity must be between 1 and 20.'; end if;
    select p.* into v_product from public.menu_products p
      join public.menu_categories c on c.id=p.category_id and c.active=true
      where p.id=(v_item->>'product_id')::uuid
        and p.restaurant_id=p_restaurant_id and p.status='ACTIVE';
    if not found then raise exception 'A selected menu item is no longer available.'; end if;
    v_line := round(v_product.base_price * v_qty, 2);
    v_subtotal := v_subtotal + v_line;
    v_count := v_count + 1;
    if v_count > 30 then raise exception 'Too many order lines.'; end if;
  end loop;

  if not v_tax_inclusive then v_tax := round(v_subtotal * v_tax_rate / 100, 2); end if;
  v_service := round(v_subtotal * v_service_rate / 100, 2);
  if p_order_type = 'DELIVERY' then v_delivery := round(coalesce(p_delivery_fee,0),2); end if;
  v_discount := round(coalesce(p_discount,0),2);
  if v_discount > v_subtotal + v_tax + v_service + v_delivery then
    raise exception 'Discount cannot exceed the order amount.';
  end if;
  v_total := v_subtotal + v_tax + v_service + v_delivery - v_discount;
  v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');

  insert into public.orders(
    restaurant_id, table_id, order_number, public_token_hash, status,
    subtotal, tax_amount, service_charge, discount_amount, total, notes,
    customer_name, customer_phone, order_type, delivery_address, delivery_area,
    delivery_fee, order_source
  )
  values(
    p_restaurant_id, p_table_id, nextval('public.restaurant_order_number_seq'),
    encode(extensions.digest(convert_to(v_token,'UTF8'),'sha256'),'hex'), 'NEW',
    v_subtotal, v_tax, v_service, v_discount, v_total,
    nullif(left(trim(coalesce(p_notes,'')),1000),''),
    left(trim(p_customer_name),120), left(trim(p_customer_phone),40),
    p_order_type,
    case when p_order_type='DELIVERY' then left(trim(p_delivery_address),500) else null end,
    case when p_order_type='DELIVERY' then nullif(left(trim(coalesce(p_delivery_area,'')),120),'') else null end,
    v_delivery, 'POS'
  )
  returning id, order_number into v_order_id, v_order_number;

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'quantity')::integer;
    select p.* into v_product from public.menu_products p
      where p.id=(v_item->>'product_id')::uuid and p.restaurant_id=p_restaurant_id and p.status='ACTIVE';
    v_line := round(v_product.base_price * v_qty, 2);
    insert into public.order_items(order_id,product_id,product_name,quantity,unit_price,line_total,special_instructions)
    values(v_order_id,v_product.id,v_product.name,v_qty,v_product.base_price,v_line,
      nullif(left(trim(coalesce(v_item->>'special_instructions','')),300),''));
  end loop;

  if p_order_type='DINE_IN' then
    update public.restaurant_tables set status='OCCUPIED', updated_at=now()
      where id=p_table_id and restaurant_id=p_restaurant_id;
  end if;

  insert into public.order_status_history(order_id,from_status,to_status,actor_user_id,note)
    values(v_order_id,null,'NEW',v_user_id,'Created from POS');

  if coalesce(p_paid,false) then
    insert into public.payments(
      restaurant_id,order_id,method,status,amount,currency,provider_reference,idempotency_key,verified_at
    ) values (
      p_restaurant_id,v_order_id,p_payment_method,'SUCCEEDED',v_total,coalesce(v_currency,'PKR'),
      'POS-'||upper(substr(replace(v_order_id::text,'-',''),1,16)),
      'pos:'||v_order_id::text,now()
    ) returning id into v_payment_id;
  end if;

  return jsonb_build_object(
    'success',true,'order_id',v_order_id,'order_number',v_order_number,
    'subtotal',v_subtotal,'tax',v_tax,'service_charge',v_service,
    'delivery_fee',v_delivery,'discount',v_discount,'total',v_total,
    'payment_received',coalesce(p_paid,false)
  );
end
$function$
;

create or replace function public.mark_order_payment_received(p_order_id uuid,p_method public.payment_method)
returns jsonb language plpgsql security definer set search_path to 'pg_catalog'
as $function$
declare v_order public.orders%rowtype; v_user_id uuid; v_payment_id uuid;
begin
 v_user_id:=auth.uid(); if v_user_id is null then raise exception 'Please sign in'; end if;
 select * into v_order from public.orders where id=p_order_id; if not found then raise exception 'Order not found'; end if;
 if not private.has_restaurant_permission(v_order.restaurant_id,'payments') then
  raise exception 'You do not have permission to confirm payments';
 end if;
 if exists(select 1 from public.memberships m where m.restaurant_id=v_order.restaurant_id and m.user_id=v_user_id and m.role::text='WAITER')
    and (v_order.order_type::text<>'DINE_IN' or v_order.table_id is null) then
  raise exception 'Waiters can only receive payment for dine-in table orders';
 end if;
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
