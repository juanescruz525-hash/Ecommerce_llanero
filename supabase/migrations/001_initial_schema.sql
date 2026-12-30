create extension if not exists pgcrypto;

create type public.app_role as enum ('customer', 'admin');
create type public.cart_status as enum ('active', 'checked_out');
create type public.order_status as enum ('confirmed', 'preparing', 'shipped', 'delivered', 'cancelled');
create type public.payment_status as enum ('succeeded');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '', phone text,
  role public.app_role not null default 'customer',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.addresses (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(id) on delete cascade,
  recipient text not null, line1 text not null, line2 text, city text not null, department text not null,
  postal_code text, phone text not null, is_default boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index addresses_one_default_per_user on public.addresses(user_id) where is_default;
create or replace function public.keep_single_default_address() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.is_default then update public.addresses set is_default=false where user_id=new.user_id and id is distinct from new.id; end if;
  return new;
end $$;
create trigger addresses_single_default before insert or update of is_default,user_id on public.addresses for each row execute function public.keep_single_default_address();
create table public.categories (
  id uuid primary key default gen_random_uuid(), name text not null, slug text not null unique,
  description text not null default '', is_active boolean not null default true, created_at timestamptz not null default now()
);
create table public.products (
  id uuid primary key default gen_random_uuid(), category_id uuid references public.categories(id) on delete set null,
  name text not null, slug text not null unique, description text not null default '', sku text not null unique,
  price_cop integer not null check (price_cop >= 0), is_published boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index products_public_created on public.products(is_published, created_at desc);
create index products_category on public.products(category_id);
create table public.product_images (
  id uuid primary key default gen_random_uuid(), product_id uuid not null references public.products(id) on delete cascade,
  storage_path text not null unique, alt_text text not null default '', sort_order integer not null default 0,
  is_primary boolean not null default false, created_at timestamptz not null default now()
);
create unique index product_images_one_primary on public.product_images(product_id) where is_primary;
create or replace function public.keep_single_primary_image() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.is_primary then update public.product_images set is_primary=false where product_id=new.product_id and id is distinct from new.id; end if;
  return new;
end $$;
create trigger product_images_single_primary before insert or update of is_primary,product_id on public.product_images for each row execute function public.keep_single_primary_image();
create table public.inventory (
  product_id uuid primary key references public.products(id) on delete cascade,
  quantity_available integer not null default 0 check(quantity_available >= 0), updated_at timestamptz not null default now()
);
create table public.inventory_movements (
  id uuid primary key default gen_random_uuid(), product_id uuid not null references public.products(id),
  adjustment integer not null check(adjustment <> 0), reason text not null, actor_id uuid references public.profiles(id),
  order_id uuid, created_at timestamptz not null default now()
);
create table public.carts (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(id) on delete cascade,
  status public.cart_status not null default 'active', created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create unique index carts_one_active_per_user on public.carts(user_id) where status = 'active';
create table public.cart_items (
  id uuid primary key default gen_random_uuid(), cart_id uuid not null references public.carts(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict, quantity integer not null check(quantity between 1 and 99),
  unique(cart_id, product_id)
);
create table public.orders (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(id),
  status public.order_status not null default 'confirmed', payment_status public.payment_status not null default 'succeeded',
  currency char(3) not null default 'COP' check(currency = 'COP'), subtotal_cop integer not null check(subtotal_cop >= 0),
  shipping_cop integer not null default 0 check(shipping_cop >= 0), total_cop integer not null check(total_cop >= 0),
  shipping_address jsonb not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index orders_user_created on public.orders(user_id, created_at desc);
create table public.order_items (
  id uuid primary key default gen_random_uuid(), order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null, product_name text not null, sku text not null,
  unit_price_cop integer not null check(unit_price_cop >= 0), quantity integer not null check(quantity > 0),
  line_total_cop integer generated always as (unit_price_cop * quantity) stored
);
alter table public.inventory_movements add constraint inventory_movements_order_fk foreign key(order_id) references public.orders(id);
create table public.payments (
  id uuid primary key default gen_random_uuid(), order_id uuid not null unique references public.orders(id) on delete cascade,
  provider text not null default 'simulation' check(provider = 'simulation'), status public.payment_status not null default 'succeeded',
  amount_cop integer not null check(amount_cop >= 0), reference text not null unique default ('SIM-' || gen_random_uuid()::text),
  created_at timestamptz not null default now()
);
create table public.order_status_history (
  id uuid primary key default gen_random_uuid(), order_id uuid not null references public.orders(id) on delete cascade,
  previous_status public.order_status, new_status public.order_status not null, actor_id uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create or replace function public.create_profile_for_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(id, full_name) values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', '')) on conflict (id) do nothing;
  return new;
end $$;
create trigger auth_user_profile after insert on auth.users for each row execute function public.create_profile_for_user();

create or replace function public.add_cart_item(p_user_id uuid, p_product_id uuid, p_quantity integer) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_cart uuid; v_stock integer; v_qty integer;
begin
  if p_quantity < 1 or p_quantity > 99 then raise exception 'Cantidad inválida'; end if;
  select i.quantity_available into v_stock from public.inventory i join public.products p on p.id=i.product_id where i.product_id=p_product_id and p.is_published;
  if not found or v_stock < p_quantity then raise exception 'Inventario insuficiente'; end if;
  select id into v_cart from public.carts where user_id=p_user_id and status='active' for update;
  if v_cart is null then insert into public.carts(user_id) values(p_user_id) returning id into v_cart; end if;
  insert into public.cart_items(cart_id, product_id, quantity) values(v_cart,p_product_id,p_quantity)
  on conflict(cart_id,product_id) do update set quantity=public.cart_items.quantity + excluded.quantity returning quantity into v_qty;
  if v_qty > 99 or v_qty > v_stock then raise exception 'Inventario insuficiente para esa cantidad'; end if;
  return jsonb_build_object('cart_id',v_cart,'quantity',v_qty);
end $$;
create or replace function public.update_cart_item(p_user_id uuid, p_item_id uuid, p_quantity integer) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_stock integer; v_cart uuid;
begin
  select ci.cart_id, i.quantity_available into v_cart,v_stock from public.cart_items ci join public.carts c on c.id=ci.cart_id join public.inventory i on i.product_id=ci.product_id where ci.id=p_item_id and c.user_id=p_user_id and c.status='active';
  if not found then raise exception 'Artículo no encontrado'; end if;
  if p_quantity < 1 or p_quantity > 99 or p_quantity > v_stock then raise exception 'Cantidad inválida o inventario insuficiente'; end if;
  update public.cart_items set quantity=p_quantity where id=p_item_id;
  return jsonb_build_object('item_id',p_item_id,'quantity',p_quantity);
end $$;
create or replace function public.remove_cart_item(p_user_id uuid, p_item_id uuid) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  delete from public.cart_items ci using public.carts c where ci.cart_id=c.id and c.user_id=p_user_id and c.status='active' and ci.id=p_item_id;
  return found;
end $$;

create or replace function public.checkout_order(p_user_id uuid, p_address_id uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_cart uuid; v_address jsonb; v_order uuid; v_subtotal integer:=0; item record;
begin
  select to_jsonb(a)-'user_id'-'created_at' into v_address from public.addresses a where a.id=p_address_id and a.user_id=p_user_id;
  if v_address is null then raise exception 'Dirección no encontrada'; end if;
  select id into v_cart from public.carts where user_id=p_user_id and status='active' for update;
  if v_cart is null then raise exception 'El carrito está vacío'; end if;
  if not exists(select 1 from public.cart_items where cart_id=v_cart) then raise exception 'El carrito está vacío'; end if;
  -- Lock inventory rows in a stable order, verify all products, then decrement atomically.
  perform i.product_id from public.cart_items ci join public.inventory i on i.product_id=ci.product_id where ci.cart_id=v_cart order by i.product_id for update of i;
  for item in select ci.product_id,ci.quantity,p.name,p.sku,p.price_cop,i.quantity_available,p.is_published from public.cart_items ci join public.products p on p.id=ci.product_id join public.inventory i on i.product_id=p.id where ci.cart_id=v_cart order by ci.product_id loop
    if not item.is_published or item.quantity_available < item.quantity then raise exception 'Producto no disponible o inventario insuficiente'; end if;
    v_subtotal:=v_subtotal + item.price_cop*item.quantity;
  end loop;
  insert into public.orders(user_id,status,payment_status,subtotal_cop,shipping_cop,total_cop,shipping_address)
  values(p_user_id,'confirmed','succeeded',v_subtotal,0,v_subtotal,v_address) returning id into v_order;
  for item in select ci.product_id,ci.quantity,p.name,p.sku,p.price_cop from public.cart_items ci join public.products p on p.id=ci.product_id where ci.cart_id=v_cart loop
    insert into public.order_items(order_id,product_id,product_name,sku,unit_price_cop,quantity) values(v_order,item.product_id,item.name,item.sku,item.price_cop,item.quantity);
    update public.inventory set quantity_available=quantity_available-item.quantity,updated_at=now() where product_id=item.product_id;
    insert into public.inventory_movements(product_id,adjustment,reason,order_id) values(item.product_id,-item.quantity,'Compra confirmada',v_order);
  end loop;
  insert into public.payments(order_id,amount_cop) values(v_order,v_subtotal);
  insert into public.order_status_history(order_id,new_status,actor_id) values(v_order,'confirmed',p_user_id);
  update public.carts set status='checked_out',updated_at=now() where id=v_cart;
  return jsonb_build_object('order_id',v_order,'status','confirmed','payment_status','succeeded','total_cop',v_subtotal,'currency','COP');
end $$;

create or replace function public.admin_create_product(p_product jsonb, p_stock integer) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  insert into public.products(category_id,name,slug,description,sku,price_cop,is_published)
  values((p_product->>'category_id')::uuid,p_product->>'name',p_product->>'slug',coalesce(p_product->>'description',''),p_product->>'sku',(p_product->>'price_cop')::integer,(p_product->>'is_published')::boolean) returning id into v_id;
  insert into public.inventory(product_id,quantity_available) values(v_id,p_stock);
  return jsonb_build_object('id',v_id);
end $$;
create or replace function public.adjust_inventory(p_product_id uuid,p_adjustment integer,p_reason text,p_actor_id uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_qty integer;
begin
  update public.inventory set quantity_available=quantity_available+p_adjustment,updated_at=now() where product_id=p_product_id and quantity_available+p_adjustment>=0 returning quantity_available into v_qty;
  if not found then raise exception 'Producto inexistente o el ajuste dejaría inventario negativo'; end if;
  insert into public.inventory_movements(product_id,adjustment,reason,actor_id) values(p_product_id,p_adjustment,p_reason,p_actor_id);
  return jsonb_build_object('product_id',p_product_id,'quantity_available',v_qty);
end $$;
create or replace function public.set_order_status(p_order_id uuid,p_status public.order_status,p_actor_id uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_old public.order_status;
begin
  select status into v_old from public.orders where id=p_order_id for update;
  if not found then raise exception 'Pedido no encontrado'; end if;
  if v_old in ('delivered','cancelled') then raise exception 'El estado final del pedido no se puede cambiar'; end if;
  if not ((v_old='confirmed' and p_status in ('preparing','cancelled')) or (v_old='preparing' and p_status in ('shipped','cancelled')) or (v_old='shipped' and p_status='delivered')) then raise exception 'Transición de estado inválida'; end if;
  if p_status='cancelled' then
    update public.inventory i set quantity_available=i.quantity_available+oi.quantity,updated_at=now()
      from public.order_items oi where oi.order_id=p_order_id and oi.product_id=i.product_id;
    insert into public.inventory_movements(product_id,adjustment,reason,actor_id,order_id)
      select oi.product_id,oi.quantity,'Pedido cancelado',p_actor_id,p_order_id from public.order_items oi where oi.order_id=p_order_id and oi.product_id is not null;
  end if;
  update public.orders set status=p_status,updated_at=now() where id=p_order_id;
  insert into public.order_status_history(order_id,previous_status,new_status,actor_id) values(p_order_id,v_old,p_status,p_actor_id);
  return jsonb_build_object('order_id',p_order_id,'status',p_status);
end $$;
create or replace function public.sales_report(p_from timestamptz default null,p_to timestamptz default null) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('orders',count(*),'sales_cop',coalesce(sum(total_cop),0),'average_order_cop',coalesce(round(avg(total_cop)),0)) from public.orders where payment_status='succeeded' and (p_from is null or created_at>=p_from) and (p_to is null or created_at<p_to)
$$;

-- All application access goes through Express using the server-only service key.
alter table public.profiles enable row level security;
alter table public.addresses enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.product_images enable row level security;
alter table public.inventory enable row level security;
alter table public.inventory_movements enable row level security;
alter table public.carts enable row level security;
alter table public.cart_items enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.payments enable row level security;
alter table public.order_status_history enable row level security;

revoke all on all tables in schema public from anon, authenticated;
revoke execute on function public.add_cart_item(uuid,uuid,integer) from public, anon, authenticated;
revoke execute on function public.update_cart_item(uuid,uuid,integer) from public, anon, authenticated;
revoke execute on function public.remove_cart_item(uuid,uuid) from public, anon, authenticated;
revoke execute on function public.checkout_order(uuid,uuid) from public, anon, authenticated;
revoke execute on function public.admin_create_product(jsonb,integer) from public, anon, authenticated;
revoke execute on function public.adjust_inventory(uuid,integer,text,uuid) from public, anon, authenticated;
revoke execute on function public.set_order_status(uuid,public.order_status,uuid) from public, anon, authenticated;
revoke execute on function public.sales_report(timestamptz,timestamptz) from public, anon, authenticated;
grant execute on function public.add_cart_item(uuid,uuid,integer),public.update_cart_item(uuid,uuid,integer),public.remove_cart_item(uuid,uuid),public.checkout_order(uuid,uuid),public.admin_create_product(jsonb,integer),public.adjust_inventory(uuid,integer,text,uuid),public.set_order_status(uuid,public.order_status,uuid),public.sales_report(timestamptz,timestamptz) to service_role;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('product-images','product-images',true,5242880,array['image/jpeg','image/png','image/webp'])
on conflict(id) do nothing;
