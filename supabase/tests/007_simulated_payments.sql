begin;
select plan(12);

create temp table payment_fixture(actor_id uuid,product_id uuid,address_id uuid,approved_tx uuid,rejected_tx uuid,cancelled_tx uuid,expired_tx uuid);
insert into payment_fixture(actor_id) select (select id from public.profiles order by created_at limit 1);
select ok(actor_id is not null,'el test tiene un perfil de Auth') from payment_fixture;
delete from public.carts where user_id=(select actor_id from payment_fixture) and status='active';

with p as (
  insert into public.products(name,slug,description,sku,price_cop,is_published)
  values('Pago demo test','payment-test-'||gen_random_uuid(),'Fixture rollback','PAY-'||gen_random_uuid(),1000,true) returning id
), i as (insert into public.inventory(product_id,quantity_available) select id,3 from p returning product_id)
update payment_fixture set product_id=i.product_id from i;
insert into public.inventory_movements(product_id,adjustment,reason,actor_id,movement_type,quantity,stock_before,stock_after)
select product_id,3,'Saldo inicial de prueba',actor_id,'initial',3,0,3 from payment_fixture;
insert into public.addresses(user_id,recipient,line1,city,department,phone)
select actor_id,'Comprador demo','Calle demo 10','Villavicencio','Meta','3000000000' from payment_fixture;
update payment_fixture set address_id=(select id from public.addresses where user_id=payment_fixture.actor_id order by created_at desc limit 1);

create function pg_temp.make_simulated_payment(p_method text) returns uuid language plpgsql as $$
declare v_actor uuid;v_product uuid;v_address uuid;v_cart uuid;v_result jsonb;
begin
  select actor_id,product_id,address_id into v_actor,v_product,v_address from payment_fixture;
  insert into public.carts(user_id,status) values(v_actor,'active') returning id into v_cart;
  insert into public.cart_items(cart_id,product_id,quantity) values(v_cart,v_product,1);
  v_result:=public.checkout_order(v_actor,v_address,gen_random_uuid(),p_method);
  return (v_result->>'transaction_id')::uuid;
end $$;

update payment_fixture set approved_tx=pg_temp.make_simulated_payment('pse');
select is((select status from public.payments where transaction_id=(select approved_tx from payment_fixture)),'pending','crea la transacción pendiente');
select is((select quantity_available from public.inventory where product_id=(select product_id from payment_fixture)),3,'el inicio de pago no descuenta existencias');
select is((select public.start_simulated_payment(approved_tx,actor_id,gen_random_uuid())->>'status' from payment_fixture),'processing','registra el procesamiento');
select public.resolve_simulated_payment(approved_tx,'approved',actor_id,gen_random_uuid(),'Aprobación de fixture') from payment_fixture;
select is((select status from public.payments where transaction_id=(select approved_tx from payment_fixture)),'approved','aprueba la transacción en PostgreSQL');
select is((select status from public.orders where id=(select order_id from public.payments where transaction_id=(select approved_tx from payment_fixture))),'confirmed','confirma el pedido después de aprobar');
select is((select quantity_available from public.inventory where product_id=(select product_id from payment_fixture)),2,'descuenta stock solo después de aprobar');

update payment_fixture set rejected_tx=pg_temp.make_simulated_payment('card_credit');
select public.resolve_simulated_payment(rejected_tx,'rejected',actor_id,gen_random_uuid(),'Rechazo de fixture') from payment_fixture;
select is((select status from public.payments where transaction_id=(select rejected_tx from payment_fixture)),'rejected','registra pago rechazado');
select is((select quantity_available from public.inventory where product_id=(select product_id from payment_fixture)),2,'rechazo no descuenta inventario');

update payment_fixture set cancelled_tx=pg_temp.make_simulated_payment('card_debit');
select public.cancel_simulated_payment(cancelled_tx,actor_id,gen_random_uuid()) from payment_fixture;
select is((select status from public.payments where transaction_id=(select cancelled_tx from payment_fixture)),'cancelled','registra cancelación del cliente');
update payment_fixture set expired_tx=pg_temp.make_simulated_payment('bank_transfer');
select public.resolve_simulated_payment(expired_tx,'expired',actor_id,gen_random_uuid(),'Expiración de fixture') from payment_fixture;
select is((select status from public.payments where transaction_id=(select expired_tx from payment_fixture)),'expired','registra transacción expirada');
select is((select quantity_available from public.inventory where product_id=(select product_id from payment_fixture)),2,'cancelar o expirar no descuenta inventario');

select * from finish();
rollback;
