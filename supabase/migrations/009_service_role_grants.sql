-- Grant the server-only service_role the table privileges required by Express.
-- RLS remains enabled. Never put this key in the browser or NEXT_PUBLIC_* env.
grant usage on schema public to service_role;

grant select, update on public.profiles to service_role;
grant select, insert, update, delete on public.addresses to service_role;
grant select, insert, update on public.categories to service_role;
grant select, insert, update on public.products to service_role;
grant select, insert, update, delete on public.product_images to service_role;

grant select, insert, update on public.inventory to service_role;
grant select on public.inventory_movements to service_role;
grant select on public.carts to service_role;
grant select on public.cart_items to service_role;
grant select on public.orders to service_role;
grant select on public.order_items to service_role;
grant select on public.payments to service_role;
grant select on public.payment_events to service_role;
grant select on public.order_status_history to service_role;
grant select, insert on public.admin_audit_logs to service_role;
