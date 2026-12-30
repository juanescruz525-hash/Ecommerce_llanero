-- Administrative metrics, account status, and an append-only audit trail.
alter table public.profiles add column if not exists is_active boolean not null default true;

create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null,
  resource text not null,
  resource_id text,
  http_method text not null,
  outcome integer not null,
  created_at timestamptz not null default now()
);
create index if not exists admin_audit_logs_created on public.admin_audit_logs(created_at desc);
alter table public.admin_audit_logs enable row level security;
revoke all on public.admin_audit_logs from anon, authenticated;
grant select, insert on public.admin_audit_logs to service_role;

create or replace function public.admin_set_user_role(p_actor_id uuid,p_user_id uuid,p_role public.app_role) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_old public.app_role; v_admins integer;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('admin-roster',0));
  select role into v_old from public.profiles where id=p_user_id for update;
  if not found then raise exception 'Usuario no encontrado'; end if;
  if v_old='admin' and p_role='customer' then
    select count(*) into v_admins from public.profiles where role='admin' and is_active;
    if v_admins<=1 then raise exception 'Debe permanecer al menos un administrador'; end if;
  end if;
  update public.profiles set role=p_role,updated_at=now() where id=p_user_id;
  insert into public.admin_audit_logs(actor_id,action,resource,resource_id,http_method,outcome)
  values(p_actor_id,'role_changed','user',p_user_id::text,'RPC',200);
  return jsonb_build_object('id',p_user_id,'role',p_role);
end $$;
revoke execute on function public.admin_set_user_role(uuid,uuid,public.app_role) from public,anon,authenticated;
grant execute on function public.admin_set_user_role(uuid,uuid,public.app_role) to service_role;

create or replace function public.admin_set_user_active(p_actor_id uuid,p_user_id uuid,p_is_active boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_role public.app_role; v_active boolean; v_admins integer;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('admin-roster',0));
  select role,is_active into v_role,v_active from public.profiles where id=p_user_id for update;
  if not found then raise exception 'Usuario no encontrado'; end if;
  if p_user_id=p_actor_id and not p_is_active then raise exception 'No puedes desactivar tu propia cuenta administrativa'; end if;
  if v_role='admin' and v_active and not p_is_active then
    select count(*) into v_admins from public.profiles where role='admin' and is_active;
    if v_admins<=1 then raise exception 'Debe permanecer al menos un administrador activo'; end if;
  end if;
  update public.profiles set is_active=p_is_active,updated_at=now() where id=p_user_id;
  insert into public.admin_audit_logs(actor_id,action,resource,resource_id,http_method,outcome)
  values(p_actor_id,case when p_is_active then 'account_activated' else 'account_deactivated' end,'user',p_user_id::text,'RPC',200);
  return jsonb_build_object('id',p_user_id,'is_active',p_is_active);
end $$;
revoke execute on function public.admin_set_user_active(uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.admin_set_user_active(uuid,uuid,boolean) to service_role;

create or replace function public.admin_dashboard_metrics(p_from timestamptz default null,p_to timestamptz default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'total_sales_cop',coalesce((select sum(o.total_cop) from public.orders o where o.payment_status in ('approved','succeeded')),0),
    'total_orders',(select count(*) from public.orders),
    'pending_orders',(select count(*) from public.orders where status='pending_payment'),
    'completed_orders',(select count(*) from public.orders where status='delivered'),
    'registered_products',(select count(*) from public.products),
    'sold_out_products',(select count(*) from public.inventory where quantity_available=0),
    'low_stock_products',(select count(*) from public.inventory where quantity_available>0 and quantity_available<=low_stock_threshold),
    'registered_users',(select count(*) from public.profiles where role='customer'),
    'period_revenue_cop',coalesce((select sum(o.total_cop) from public.orders o where o.payment_status in ('approved','succeeded') and (p_from is null or o.created_at>=p_from) and (p_to is null or o.created_at<p_to)),0)
  )
$$;
revoke execute on function public.admin_dashboard_metrics(timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.admin_dashboard_metrics(timestamptz,timestamptz) to service_role;

create or replace function public.admin_report_data(p_from timestamptz default null,p_to timestamptz default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'sales_by_day',coalesce((select jsonb_agg(jsonb_build_object('date',d.day,'sales_cop',d.amount,'orders',d.orders) order by d.day) from (
      select date_trunc('day',o.created_at)::date as day,sum(o.total_cop)::bigint as amount,count(*) as orders from public.orders o
      where o.payment_status in ('approved','succeeded') and (p_from is null or o.created_at>=p_from) and (p_to is null or o.created_at<p_to)
      group by 1
    ) d),'[]'::jsonb),
    'top_products',coalesce((select jsonb_agg(jsonb_build_object('product_name',t.product_name,'sku',t.sku,'units_sold',t.units_sold,'sales_cop',t.sales_cop) order by t.units_sold desc) from (
      select oi.product_name,oi.sku,sum(oi.quantity)::bigint as units_sold,sum(oi.line_total_cop)::bigint as sales_cop
      from public.order_items oi join public.orders o on o.id=oi.order_id where o.payment_status in ('approved','succeeded')
        and (p_from is null or o.created_at>=p_from) and (p_to is null or o.created_at<p_to)
      group by oi.product_name,oi.sku order by sum(oi.quantity) desc limit 10
    ) t),'[]'::jsonb),
    'orders_by_status',coalesce((select jsonb_object_agg(s.status,s.count) from (select o.status,count(*) as count from public.orders o where (p_from is null or o.created_at>=p_from) and (p_to is null or o.created_at<p_to) group by o.status) s),'{}'::jsonb),
    'inventory_available',coalesce((select jsonb_agg(jsonb_build_object('product_name',p.name,'sku',p.sku,'quantity_available',i.quantity_available,'low_stock_threshold',i.low_stock_threshold) order by p.name) from public.inventory i join public.products p on p.id=i.product_id),'[]'::jsonb)
  )
$$;
revoke execute on function public.admin_report_data(timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.admin_report_data(timestamptz,timestamptz) to service_role;
