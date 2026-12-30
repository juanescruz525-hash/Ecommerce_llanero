-- Auditable stock ledger. All inventory writes are performed by SECURITY DEFINER RPCs.
alter table public.inventory add column if not exists low_stock_threshold integer not null default 5 check (low_stock_threshold >= 0);
alter table public.inventory_movements add column if not exists movement_type text;
alter table public.inventory_movements add column if not exists quantity integer;
alter table public.inventory_movements add column if not exists stock_before integer;
alter table public.inventory_movements add column if not exists stock_after integer;
alter table public.inventory_movements drop constraint if exists inventory_movements_adjustment_check;
alter table public.order_items add column if not exists returned_quantity integer not null default 0;
alter table public.order_items drop constraint if exists order_items_returned_quantity_check;
alter table public.order_items add constraint order_items_returned_quantity_check check (returned_quantity >= 0 and returned_quantity <= quantity);

-- Existing signed adjustments remain the ledger delta for compatibility.
update public.inventory_movements
set movement_type = case
      when lower(reason) like '%compra confirmada%' then 'sale'
      when lower(reason) like '%pedido cancelado%' then 'cancellation'
      when adjustment > 0 then 'entry'
      else 'adjustment'
    end,
    quantity = abs(adjustment)
where movement_type is null;
update public.inventory_movements m set actor_id = o.user_id
from public.orders o where m.order_id = o.id and m.actor_id is null and m.movement_type = 'sale';

-- Reconstruct historical snapshots from the current balance and existing signed movements.
with openings as (
  select i.product_id, i.quantity_available - coalesce(sum(m.adjustment), 0) as opening_stock
  from public.inventory i left join public.inventory_movements m on m.product_id = i.product_id
  group by i.product_id, i.quantity_available
), ordered as (
  select m.id, m.product_id, m.adjustment, o.opening_stock,
         coalesce(sum(m.adjustment) over (partition by m.product_id order by m.created_at, m.id rows between unbounded preceding and 1 preceding), 0) as prior_delta
  from public.inventory_movements m join openings o using (product_id)
  where m.movement_type is null or m.stock_before is null
)
update public.inventory_movements m
set movement_type = coalesce(m.movement_type, case when m.adjustment < 0 then 'adjustment' else 'entry' end),
    quantity = coalesce(m.quantity, abs(m.adjustment)),
    stock_before = greatest(0, ordered.opening_stock + ordered.prior_delta),
    stock_after = greatest(0, ordered.opening_stock + ordered.prior_delta + ordered.adjustment)
from ordered where ordered.id = m.id;

-- Store the reconstructed opening balance as a ledger entry, before all older movements.
with totals as (
  select i.product_id, i.quantity_available - coalesce(sum(m.adjustment), 0) as opening_stock
  from public.inventory i left join public.inventory_movements m on m.product_id = i.product_id
  group by i.product_id, i.quantity_available
)
insert into public.inventory_movements(product_id, adjustment, reason, movement_type, quantity, stock_before, stock_after, created_at)
select product_id, opening_stock, 'Saldo inicial reconstruido al habilitar auditoría', 'initial', opening_stock, 0, opening_stock,
       coalesce((select min(m.created_at) from public.inventory_movements m where m.product_id = totals.product_id), now()) - interval '1 microsecond'
from totals where opening_stock >= 0;

alter table public.inventory_movements alter column movement_type set not null;
alter table public.inventory_movements alter column quantity set not null;
alter table public.inventory_movements alter column stock_before set not null;
alter table public.inventory_movements alter column stock_after set not null;
alter table public.inventory_movements drop constraint if exists inventory_movements_type_check;
alter table public.inventory_movements add constraint inventory_movements_type_check
  check (movement_type in ('initial','entry','exit','sale','adjustment','return','cancellation'));
alter table public.inventory_movements drop constraint if exists inventory_movements_snapshots_check;
alter table public.inventory_movements add constraint inventory_movements_snapshots_check
  check (quantity >= 0 and stock_before >= 0 and stock_after >= 0 and stock_after - stock_before = adjustment);
alter table public.inventory_movements add constraint inventory_movements_adjustment_check
  check (adjustment <> 0 or movement_type = 'initial');
create index if not exists inventory_movements_product_created on public.inventory_movements(product_id, created_at desc);
create index if not exists inventory_movements_created on public.inventory_movements(created_at desc);

create or replace function public.apply_inventory_movement(
  p_product_id uuid, p_delta integer, p_type text, p_reason text, p_actor_id uuid, p_order_id uuid default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_before integer; v_after integer;
begin
  if p_delta = 0 or p_reason is null or length(trim(p_reason)) < 3 then raise exception 'Movimiento o motivo inválido'; end if;
  if p_type not in ('entry','exit','sale','adjustment','return','cancellation') then raise exception 'Tipo de movimiento inválido'; end if;
  if (p_type in ('entry','return','cancellation') and p_delta < 0) or (p_type in ('exit','sale') and p_delta > 0) then raise exception 'El signo no corresponde al tipo de movimiento'; end if;
  select quantity_available into v_before from public.inventory where product_id = p_product_id for update;
  if not found then raise exception 'Producto sin registro de inventario'; end if;
  v_after := v_before + p_delta;
  if v_after < 0 then raise exception 'Inventario insuficiente'; end if;
  update public.inventory set quantity_available = v_after, updated_at = now() where product_id = p_product_id;
  insert into public.inventory_movements(product_id, adjustment, reason, actor_id, order_id, movement_type, quantity, stock_before, stock_after)
  values (p_product_id, p_delta, trim(p_reason), p_actor_id, p_order_id, p_type, abs(p_delta), v_before, v_after);
  return jsonb_build_object('product_id', p_product_id, 'movement_type', p_type, 'quantity', abs(p_delta), 'stock_before', v_before, 'stock_after', v_after);
end $$;

create or replace function public.admin_create_product(p_product jsonb, p_stock integer, p_actor_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_stock < 0 then raise exception 'El inventario inicial no puede ser negativo'; end if;
  insert into public.products(category_id,name,slug,description,sku,price_cop,price_before_cop,is_published,is_featured)
  values(nullif(p_product->>'category_id','')::uuid,p_product->>'name',p_product->>'slug',coalesce(p_product->>'description',''),p_product->>'sku',(p_product->>'price_cop')::integer,nullif(p_product->>'price_before_cop','')::integer,coalesce((p_product->>'is_published')::boolean,false),coalesce((p_product->>'is_featured')::boolean,false)) returning id into v_id;
  insert into public.inventory(product_id, quantity_available) values(v_id, p_stock);
  insert into public.inventory_movements(product_id, adjustment, reason, actor_id, movement_type, quantity, stock_before, stock_after)
  values(v_id, p_stock, 'Existencias iniciales del producto', p_actor_id, 'initial', p_stock, 0, p_stock);
  return jsonb_build_object('id',v_id,'quantity_available',p_stock);
end $$;

create or replace function public.adjust_inventory(p_product_id uuid,p_adjustment integer,p_reason text,p_actor_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  return public.apply_inventory_movement(p_product_id, p_adjustment, 'adjustment', p_reason, p_actor_id);
end $$;
create or replace function public.receive_inventory(p_product_id uuid,p_quantity integer,p_reason text,p_actor_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if p_quantity <= 0 then raise exception 'La cantidad debe ser mayor que cero'; end if;
  return public.apply_inventory_movement(p_product_id, p_quantity, 'entry', p_reason, p_actor_id);
end $$;
create or replace function public.issue_inventory(p_product_id uuid,p_quantity integer,p_reason text,p_actor_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if p_quantity <= 0 then raise exception 'La cantidad debe ser mayor que cero'; end if;
  return public.apply_inventory_movement(p_product_id, -p_quantity, 'exit', p_reason, p_actor_id);
end $$;
create or replace function public.set_low_stock_threshold(p_product_id uuid,p_threshold integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if p_threshold < 0 then raise exception 'El umbral no puede ser negativo'; end if;
  update public.inventory set low_stock_threshold = p_threshold where product_id = p_product_id;
  if not found then raise exception 'Producto sin registro de inventario'; end if;
  return jsonb_build_object('product_id', p_product_id, 'low_stock_threshold', p_threshold);
end $$;

-- Cart mutations take the same cart lock as checkout so order lines and totals
-- cannot observe different versions of the cart during one purchase.
create or replace function public.update_cart_item(p_user_id uuid,p_item_id uuid,p_quantity integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_cart uuid; v_stock integer;
begin
  if p_quantity < 1 or p_quantity > 99 then raise exception 'Cantidad inválida'; end if;
  select id into v_cart from public.carts where user_id=p_user_id and status='active' for update;
  if not found then raise exception 'Carrito no encontrado'; end if;
  select i.quantity_available into v_stock from public.cart_items ci join public.inventory i on i.product_id=ci.product_id where ci.id=p_item_id and ci.cart_id=v_cart;
  if not found then raise exception 'Artículo no encontrado'; end if;
  if p_quantity > v_stock then raise exception 'Inventario insuficiente'; end if;
  update public.cart_items set quantity=p_quantity where id=p_item_id;
  return jsonb_build_object('item_id',p_item_id,'quantity',p_quantity);
end $$;
create or replace function public.remove_cart_item(p_user_id uuid,p_item_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_cart uuid;
begin
  select id into v_cart from public.carts where user_id=p_user_id and status='active' for update;
  if not found then return false; end if;
  delete from public.cart_items where cart_id=v_cart and id=p_item_id;
  return found;
end $$;

create or replace function public.checkout_order(p_user_id uuid, p_address_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_cart uuid; v_address jsonb; v_order uuid; v_subtotal integer := 0; item record; v_result jsonb;
begin
  select to_jsonb(a)-'user_id'-'created_at' into v_address from public.addresses a where a.id=p_address_id and a.user_id=p_user_id;
  if v_address is null then raise exception 'Dirección no encontrada'; end if;
  select id into v_cart from public.carts where user_id=p_user_id and status='active' for update;
  if v_cart is null or not exists(select 1 from public.cart_items where cart_id=v_cart) then raise exception 'El carrito está vacío'; end if;
  -- Locks all inventory rows in deterministic order. Concurrent checkouts serialize here.
  perform i.product_id from public.cart_items ci join public.inventory i on i.product_id=ci.product_id
    where ci.cart_id=v_cart order by i.product_id for update of i;
  for item in select ci.product_id,ci.quantity,p.name,p.sku,p.price_cop,i.quantity_available,p.is_published
    from public.cart_items ci join public.products p on p.id=ci.product_id join public.inventory i on i.product_id=p.id
    where ci.cart_id=v_cart order by ci.product_id loop
    if not item.is_published or item.quantity_available < item.quantity then raise exception 'Producto no disponible o inventario insuficiente'; end if;
    v_subtotal := v_subtotal + item.price_cop * item.quantity;
  end loop;
  insert into public.orders(user_id,status,payment_status,subtotal_cop,shipping_cop,total_cop,shipping_address)
  values(p_user_id,'confirmed','succeeded',v_subtotal,0,v_subtotal,v_address) returning id into v_order;
  for item in select ci.product_id,ci.quantity,p.name,p.sku,p.price_cop from public.cart_items ci join public.products p on p.id=ci.product_id where ci.cart_id=v_cart order by ci.product_id loop
    insert into public.order_items(order_id,product_id,product_name,sku,unit_price_cop,quantity) values(v_order,item.product_id,item.name,item.sku,item.price_cop,item.quantity);
    v_result := public.apply_inventory_movement(item.product_id,-item.quantity,'sale','Compra confirmada',p_user_id,v_order);
  end loop;
  insert into public.payments(order_id,amount_cop) values(v_order,v_subtotal);
  insert into public.order_status_history(order_id,new_status,actor_id) values(v_order,'confirmed',p_user_id);
  update public.carts set status='checked_out',updated_at=now() where id=v_cart;
  return jsonb_build_object('order_id',v_order,'status','confirmed','payment_status','succeeded','total_cop',v_subtotal,'currency','COP');
end $$;

create or replace function public.set_order_status(p_order_id uuid,p_status public.order_status,p_actor_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_old public.order_status; item record;
begin
  select status into v_old from public.orders where id=p_order_id for update;
  if not found then raise exception 'Pedido no encontrado'; end if;
  if v_old in ('delivered','cancelled') then raise exception 'El estado final del pedido no se puede cambiar'; end if;
  if not ((v_old='confirmed' and p_status in ('preparing','cancelled')) or (v_old='preparing' and p_status in ('shipped','cancelled')) or (v_old='shipped' and p_status='delivered')) then raise exception 'Transición de estado inválida'; end if;
  if p_status='cancelled' then
    perform i.product_id from public.order_items oi join public.inventory i on i.product_id=oi.product_id where oi.order_id=p_order_id and oi.product_id is not null order by i.product_id for update of i;
    for item in select product_id, quantity from public.order_items where order_id=p_order_id and product_id is not null order by product_id loop
      perform public.apply_inventory_movement(item.product_id,item.quantity,'cancellation','Pedido cancelado',p_actor_id,p_order_id);
    end loop;
  end if;
  update public.orders set status=p_status,updated_at=now() where id=p_order_id;
  insert into public.order_status_history(order_id,previous_status,new_status,actor_id) values(p_order_id,v_old,p_status,p_actor_id);
  return jsonb_build_object('order_id',p_order_id,'status',p_status);
end $$;

create or replace function public.return_order_item(p_order_id uuid,p_order_item_id uuid,p_quantity integer,p_reason text,p_actor_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_status public.order_status; v_product uuid; v_ordered integer; v_returned integer;
begin
  if p_quantity <= 0 or p_reason is null or length(trim(p_reason)) < 3 then raise exception 'Cantidad o motivo de devolución inválido'; end if;
  select status into v_status from public.orders where id=p_order_id for update;
  if not found then raise exception 'Pedido no encontrado'; end if;
  if v_status <> 'delivered' then raise exception 'Solo se reciben devoluciones de pedidos entregados'; end if;
  select product_id,quantity,returned_quantity into v_product,v_ordered,v_returned from public.order_items where id=p_order_item_id and order_id=p_order_id for update;
  if not found or v_product is null then raise exception 'Artículo de pedido no disponible para devolución'; end if;
  if v_returned + p_quantity > v_ordered then raise exception 'La devolución supera la cantidad comprada'; end if;
  update public.order_items set returned_quantity=returned_quantity+p_quantity where id=p_order_item_id;
  return public.apply_inventory_movement(v_product,p_quantity,'return',p_reason,p_actor_id,p_order_id);
end $$;

create or replace function public.inventory_reconciliation() returns table(product_id uuid, quantity_available integer, ledger_quantity bigint, difference bigint)
language sql stable security definer set search_path = '' as $$
  select i.product_id, i.quantity_available, coalesce(sum(m.adjustment),0)::bigint,
         i.quantity_available::bigint - coalesce(sum(m.adjustment),0)::bigint
  from public.inventory i left join public.inventory_movements m on m.product_id=i.product_id
  group by i.product_id,i.quantity_available having i.quantity_available::bigint <> coalesce(sum(m.adjustment),0)::bigint
$$;

-- The API can read inventory and ledger, but only the RPCs above can mutate them.
revoke insert, update, delete on public.inventory, public.inventory_movements from service_role, anon, authenticated;
revoke execute on function public.apply_inventory_movement(uuid,integer,text,text,uuid,uuid) from public,anon,authenticated;
revoke execute on function public.receive_inventory(uuid,integer,text,uuid) from public,anon,authenticated;
revoke execute on function public.issue_inventory(uuid,integer,text,uuid) from public,anon,authenticated;
revoke execute on function public.set_low_stock_threshold(uuid,integer) from public,anon,authenticated;
revoke execute on function public.return_order_item(uuid,uuid,integer,text,uuid) from public,anon,authenticated;
revoke execute on function public.inventory_reconciliation() from public,anon,authenticated;
revoke execute on function public.admin_create_product(jsonb,integer) from service_role;
grant execute on function public.admin_create_product(jsonb,integer,uuid),public.adjust_inventory(uuid,integer,text,uuid),
  public.receive_inventory(uuid,integer,text,uuid),public.issue_inventory(uuid,integer,text,uuid),
  public.set_low_stock_threshold(uuid,integer),public.checkout_order(uuid,uuid),
  public.set_order_status(uuid,public.order_status,uuid),public.return_order_item(uuid,uuid,integer,text,uuid),
  public.inventory_reconciliation() to service_role;
