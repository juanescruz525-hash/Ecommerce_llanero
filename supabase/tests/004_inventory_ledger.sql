begin;
select plan(18);

create temp table inventory_test_fixture(actor_id uuid, product_id uuid, cancellation_order uuid, return_order uuid, return_item uuid, address_id uuid, checkout_key uuid, checkout_order uuid, transaction_id uuid, checkout_response jsonb, replay_response jsonb);
insert into inventory_test_fixture(actor_id) select (select id from public.profiles order by created_at limit 1);
select ok(actor_id is not null, 'el entorno local tiene un perfil para atribuir movimientos') from inventory_test_fixture;
delete from public.carts where user_id=(select actor_id from inventory_test_fixture) and status='active';

with new_product as (
  insert into public.products(name,slug,description,sku,price_cop,is_published)
  select 'Producto prueba inventario','test-inventory-'||gen_random_uuid(),'Prueba transaccional','TEST-'||gen_random_uuid(),10,false
  returning id
), stock as (
  insert into public.inventory(product_id,quantity_available)
  select id,5 from new_product returning product_id
)
update inventory_test_fixture set product_id=stock.product_id from stock;
insert into public.inventory_movements(product_id,adjustment,reason,actor_id,movement_type,quantity,stock_before,stock_after)
select product_id,5,'Saldo inicial de prueba',actor_id,'initial',5,0,5 from inventory_test_fixture;

select is((select quantity_available from public.inventory where product_id=(select product_id from inventory_test_fixture)),5,'registra el saldo inicial');
select lives_ok(format('select public.receive_inventory(%L,3,%L,%L)',product_id,'RecepciÃ³n de prueba',actor_id),'acepta una entrada de mercancÃ­a') from inventory_test_fixture;
select is((select quantity_available from public.inventory where product_id=(select product_id from inventory_test_fixture)),8,'la entrada suma existencias');
select is((select stock_before||':'||stock_after from public.inventory_movements where product_id=(select product_id from inventory_test_fixture) order by created_at desc,id desc limit 1),'5:8','el movimiento registra saldo anterior y posterior');
select throws_ok(format('select public.issue_inventory(%L,99,%L,%L)',product_id,'Salida excesiva',actor_id),'P0001','Inventario insuficiente','rechaza salida superior al saldo') from inventory_test_fixture;
select is((select quantity_available from public.inventory where product_id=(select product_id from inventory_test_fixture)),8,'un rechazo no cambia el saldo');

with new_order as (
  insert into public.orders(user_id,status,payment_status,subtotal_cop,shipping_cop,total_cop,shipping_address)
  select actor_id,'confirmed','succeeded',20,0,20,'{}'::jsonb from inventory_test_fixture returning id,user_id
), line as (
  insert into public.order_items(order_id,product_id,product_name,sku,unit_price_cop,quantity)
  select new_order.id,fixture.product_id,'Producto prueba inventario','TEST',10,2 from new_order cross join inventory_test_fixture fixture returning order_id
)
update inventory_test_fixture set cancellation_order=new_order.id from new_order;
select public.apply_inventory_movement(product_id,-2,'sale','Venta prueba de cancelaciÃ³n',actor_id,cancellation_order) from inventory_test_fixture;
select public.set_order_status(cancellation_order,'cancelled',actor_id) from inventory_test_fixture;
select is((select quantity_available from public.inventory where product_id=(select product_id from inventory_test_fixture)),8,'cancelar devuelve las unidades al saldo');
select is((select movement_type from public.inventory_movements where order_id=(select cancellation_order from inventory_test_fixture) order by created_at desc,id desc limit 1),'cancellation','audita la restituciÃ³n por cancelaciÃ³n');

with new_order as (
  insert into public.orders(user_id,status,payment_status,subtotal_cop,shipping_cop,total_cop,shipping_address)
  select actor_id,'delivered','succeeded',30,0,30,'{}'::jsonb from inventory_test_fixture returning id,user_id
), line as (
  insert into public.order_items(order_id,product_id,product_name,sku,unit_price_cop,quantity)
  select new_order.id,fixture.product_id,'Producto prueba inventario','TEST',10,3 from new_order cross join inventory_test_fixture fixture returning id,order_id
)
update inventory_test_fixture set return_order=new_order.id,return_item=line.id from new_order join line on line.order_id=new_order.id;
select public.apply_inventory_movement(product_id,-3,'sale','Venta prueba de devoluciÃ³n',actor_id,return_order) from inventory_test_fixture;
select public.return_order_item(return_order,return_item,1,'DevoluciÃ³n parcial de prueba',actor_id) from inventory_test_fixture;
select is((select returned_quantity from public.order_items where id=(select return_item from inventory_test_fixture)),1,'registra unidades devueltas');
select throws_ok(format('select public.return_order_item(%L,%L,3,%L,%L)',return_order,return_item,'DevoluciÃ³n superior al pedido',actor_id),'P0001','La devoluciÃ³n supera la cantidad comprada','rechaza devoluciÃ³n superior a lo comprado') from inventory_test_fixture;
select is((select count(*)::integer from public.inventory_reconciliation() where product_id=(select product_id from inventory_test_fixture)),0,'saldo final coincide con el ledger');

insert into public.addresses(user_id,recipient,line1,city,department,phone)
select actor_id,'Comprador de prueba','Calle de prueba 123','Villavicencio','Meta','3000000000' from inventory_test_fixture;
update inventory_test_fixture set address_id=(select id from public.addresses where user_id=inventory_test_fixture.actor_id order by created_at desc limit 1);
update inventory_test_fixture set checkout_key=gen_random_uuid();
insert into public.carts(user_id,status) select actor_id,'active' from inventory_test_fixture;
insert into public.cart_items(cart_id,product_id,quantity)
select c.id,f.product_id,1 from inventory_test_fixture f join public.carts c on c.user_id=f.actor_id and c.status='active';
with first_attempt as (
  select public.checkout_order(actor_id,address_id,checkout_key,'card_credit') as result from inventory_test_fixture
)
update inventory_test_fixture set checkout_response=first_attempt.result,checkout_order=(first_attempt.result->>'order_id')::uuid,transaction_id=(first_attempt.result->>'transaction_id')::uuid from first_attempt;
with replay as (
  select public.checkout_order(actor_id,address_id,checkout_key,'card_credit') as result from inventory_test_fixture
)
update inventory_test_fixture set replay_response=replay.result from replay;
select is((select count(*)::integer from public.orders where checkout_key=(select checkout_key from inventory_test_fixture)),1,'reintentar la clave no crea un segundo pedido');
select is((select (checkout_response->>'duplicate')::boolean from inventory_test_fixture),false,'la primera confirmaci?n crea el pedido');
select is((select (replay_response->>'duplicate')::boolean from inventory_test_fixture),true,'el reintento devuelve el pedido previo');
select is((select quantity_available from public.inventory where product_id=(select product_id from inventory_test_fixture)),6,'el checkout pendiente no descuenta inventario');
select is((select status from public.payments where transaction_id=(select transaction_id from inventory_test_fixture)),'pending','el checkout genera pago pendiente');
select is((select status from public.orders where id=(select checkout_order from inventory_test_fixture)),'pending_payment','el pedido queda pendiente de pago');

select * from finish();
rollback;

