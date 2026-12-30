alter table public.addresses add column if not exists instructions text;
alter table public.orders add column if not exists checkout_key uuid;
create unique index if not exists orders_user_checkout_key_unique on public.orders(user_id, checkout_key) where checkout_key is not null;

create or replace function public.checkout_order(p_user_id uuid,p_address_id uuid,p_idempotency_key uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_cart uuid; v_address jsonb; v_order uuid; v_subtotal integer := 0; item record; v_existing public.orders%rowtype;
begin
  if p_idempotency_key is null then raise exception 'Clave de compra requerida'; end if;
  -- Serialize concurrent retries for this account and this logical checkout.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id::text || ':' || p_idempotency_key::text, 0));
  select * into v_existing from public.orders where user_id=p_user_id and checkout_key=p_idempotency_key;
  if found then
    return jsonb_build_object('order_id',v_existing.id,'status',v_existing.status,'payment_status',v_existing.payment_status,'total_cop',v_existing.total_cop,'currency',v_existing.currency,'duplicate',true);
  end if;
  select to_jsonb(a)-'user_id'-'created_at' into v_address from public.addresses a where a.id=p_address_id and a.user_id=p_user_id;
  if v_address is null then raise exception 'Dirección no encontrada'; end if;
  select id into v_cart from public.carts where user_id=p_user_id and status='active' for update;
  if v_cart is null or not exists(select 1 from public.cart_items where cart_id=v_cart) then raise exception 'El carrito está vacío'; end if;
  -- Lock inventory in a stable order; cart RPCs take the parent cart lock too.
  perform i.product_id from public.cart_items ci join public.inventory i on i.product_id=ci.product_id
    where ci.cart_id=v_cart order by i.product_id for update of i;
  for item in select ci.product_id,ci.quantity,p.name,p.sku,p.price_cop,i.quantity_available,p.is_published
    from public.cart_items ci join public.products p on p.id=ci.product_id join public.inventory i on i.product_id=p.id
    where ci.cart_id=v_cart order by ci.product_id loop
    if not item.is_published or item.quantity_available < item.quantity then raise exception 'Producto no disponible o inventario insuficiente'; end if;
    v_subtotal := v_subtotal + item.price_cop * item.quantity;
  end loop;
  insert into public.orders(user_id,checkout_key,status,payment_status,subtotal_cop,shipping_cop,total_cop,shipping_address)
  values(p_user_id,p_idempotency_key,'confirmed','succeeded',v_subtotal,0,v_subtotal,v_address) returning id into v_order;
  for item in select ci.product_id,ci.quantity,p.name,p.sku,p.price_cop from public.cart_items ci join public.products p on p.id=ci.product_id where ci.cart_id=v_cart order by ci.product_id loop
    insert into public.order_items(order_id,product_id,product_name,sku,unit_price_cop,quantity) values(v_order,item.product_id,item.name,item.sku,item.price_cop,item.quantity);
    perform public.apply_inventory_movement(item.product_id,-item.quantity,'sale','Compra confirmada',p_user_id,v_order);
  end loop;
  insert into public.payments(order_id,amount_cop) values(v_order,v_subtotal);
  insert into public.order_status_history(order_id,new_status,actor_id) values(v_order,'confirmed',p_user_id);
  update public.carts set status='checked_out',updated_at=now() where id=v_cart;
  return jsonb_build_object('order_id',v_order,'status','confirmed','payment_status','succeeded','total_cop',v_subtotal,'currency','COP','duplicate',false);
end $$;

-- All checkout calls must include an idempotency key after this migration.
revoke execute on function public.checkout_order(uuid,uuid) from service_role;
revoke execute on function public.checkout_order(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.checkout_order(uuid,uuid,uuid) to service_role;
