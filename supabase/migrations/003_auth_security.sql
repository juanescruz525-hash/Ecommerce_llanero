-- Public sign-up can only create customer profiles. User metadata never controls the role.
alter table public.profiles add column if not exists terms_accepted_at timestamptz;
create or replace function public.create_profile_for_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(id, full_name, phone, role, terms_accepted_at)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 120),
    left(nullif(new.raw_user_meta_data ->> 'phone', ''), 30),
    'customer'::public.app_role,
    case when (new.raw_user_meta_data ->> 'terms_accepted_at') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T' then (new.raw_user_meta_data ->> 'terms_accepted_at')::timestamptz else null end
  ) on conflict (id) do nothing;
  return new;
end $$;

-- RLS read policies provide a second isolation layer for any future direct anon-key access.
drop policy if exists profiles_read_self on public.profiles;
create policy profiles_read_self on public.profiles for select to authenticated using (id = (select auth.uid()));
drop policy if exists addresses_read_self on public.addresses;
create policy addresses_read_self on public.addresses for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists carts_read_self on public.carts;
create policy carts_read_self on public.carts for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists cart_items_read_self on public.cart_items;
create policy cart_items_read_self on public.cart_items for select to authenticated using (exists (select 1 from public.carts c where c.id = cart_id and c.user_id = (select auth.uid())));
drop policy if exists orders_read_self on public.orders;
create policy orders_read_self on public.orders for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists order_items_read_self on public.order_items;
create policy order_items_read_self on public.order_items for select to authenticated using (exists (select 1 from public.orders o where o.id = order_id and o.user_id = (select auth.uid())));
drop policy if exists payments_read_self on public.payments;
create policy payments_read_self on public.payments for select to authenticated using (exists (select 1 from public.orders o where o.id = order_id and o.user_id = (select auth.uid())));
drop policy if exists order_history_read_self on public.order_status_history;
create policy order_history_read_self on public.order_status_history for select to authenticated using (exists (select 1 from public.orders o where o.id = order_id and o.user_id = (select auth.uid())));

drop policy if exists categories_read_public on public.categories;
create policy categories_read_public on public.categories for select to anon, authenticated using (is_active);
drop policy if exists products_read_public on public.products;
create policy products_read_public on public.products for select to anon, authenticated using (is_published and status in ('active', 'sold_out'));
drop policy if exists product_images_read_public on public.product_images;
create policy product_images_read_public on public.product_images for select to anon, authenticated using (exists (select 1 from public.products p where p.id = product_id and p.is_published and p.status in ('active', 'sold_out')));
drop policy if exists inventory_read_public on public.inventory;
create policy inventory_read_public on public.inventory for select to anon, authenticated using (exists (select 1 from public.products p where p.id = product_id and p.is_published and p.status in ('active', 'sold_out')));

grant select on public.profiles, public.addresses, public.carts, public.cart_items,
  public.orders, public.order_items, public.payments, public.order_status_history,
  public.categories, public.products, public.product_images, public.inventory
to authenticated;
grant select on public.categories, public.products, public.product_images, public.inventory to anon;

-- Mutation and role changes stay server-only through Express + service_role.
revoke insert, update, delete on all tables in schema public from anon, authenticated;
