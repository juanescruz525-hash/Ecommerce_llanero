-- Demo payments only. No processor, network, bank, or card data is integrated.
alter table public.orders add column if not exists cart_id uuid references public.carts(id) on delete set null;
alter table public.payments add column if not exists transaction_id uuid not null default gen_random_uuid();
alter table public.payments add column if not exists method text not null default 'card_credit';
alter table public.payments add column if not exists idempotency_key uuid;
alter table public.payments add column if not exists expires_at timestamptz;
alter table public.payments add column if not exists updated_at timestamptz not null default now();
create unique index if not exists payments_transaction_id_unique on public.payments(transaction_id);
update public.payments set idempotency_key=gen_random_uuid() where idempotency_key is null;
alter table public.payments alter column idempotency_key set not null;
alter table public.payments drop constraint if exists payments_method_check;
alter table public.payments add constraint payments_method_check check (method in ('card_credit','card_debit','pse','bank_transfer'));
update public.payments set status='approved' where status='succeeded';
update public.orders set payment_status='approved' where payment_status='succeeded';

create table if not exists public.payment_events (
  id uuid primary key default gen_random_uuid(), payment_id uuid not null references public.payments(id) on delete cascade,
  idempotency_key uuid not null, event_type text not null check(event_type in ('created','processing','pending','approved','rejected','cancelled','expired')),
  previous_status public.payment_status, new_status public.payment_status not null,
  actor_id uuid references public.profiles(id), reason text, metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(), unique(payment_id,idempotency_key)
);
create index if not exists payment_events_payment_created on public.payment_events(payment_id,created_at);
alter table public.payment_events enable row level security;
revoke all on public.payment_events from anon,authenticated;
revoke insert,update,delete on public.payments,public.payment_events from service_role,anon,authenticated;
grant select on public.payments,public.payment_events to service_role;

create or replace function public.checkout_order(p_user_id uuid,p_address_id uuid,p_idempotency_key uuid,p_payment_method text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_cart uuid; v_address jsonb; v_order uuid; v_payment uuid; v_transaction uuid; v_subtotal integer:=0; item record; v_existing public.orders%rowtype; v_existing_payment public.payments%rowtype;
begin
  if p_idempotency_key is null then raise exception 'Clave de compra requerida'; end if;
  if p_payment_method not in ('card_credit','card_debit','pse','bank_transfer') then raise exception 'Método de pago simulado inválido'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id::text||':'||p_idempotency_key::text,0));
  select * into v_existing from public.orders where user_id=p_user_id and checkout_key=p_idempotency_key;
  if found then
    select * into v_existing_payment from public.payments where order_id=v_existing.id;
    return jsonb_build_object('order_id',v_existing.id,'transaction_id',v_existing_payment.transaction_id,'status',v_existing.status,'payment_status',v_existing.payment_status,'total_cop',v_existing.total_cop,'currency',v_existing.currency,'duplicate',true);
  end if;
  select to_jsonb(a)-'user_id'-'created_at' into v_address from public.addresses a where a.id=p_address_id and a.user_id=p_user_id;
  if v_address is null then raise exception 'Dirección no encontrada'; end if;
  select id into v_cart from public.carts where user_id=p_user_id and status='active' for update;
  if v_cart is null or not exists(select 1 from public.cart_items where cart_id=v_cart) then raise exception 'El carrito está vacío'; end if;
  for item in select ci.product_id,ci.quantity,p.price_cop,p.is_published,i.quantity_available from public.cart_items ci
    join public.products p on p.id=ci.product_id join public.inventory i on i.product_id=p.id where ci.cart_id=v_cart order by ci.product_id loop
    if not item.is_published or item.quantity_available<item.quantity then raise exception 'Producto no disponible o inventario insuficiente'; end if;
    v_subtotal:=v_subtotal+item.price_cop*item.quantity;
  end loop;
  insert into public.orders(user_id,cart_id,checkout_key,status,payment_status,subtotal_cop,shipping_cop,total_cop,shipping_address)
  values(p_user_id,v_cart,p_idempotency_key,'pending_payment','pending',v_subtotal,0,v_subtotal,v_address) returning id into v_order;
  insert into public.payments(order_id,provider,status,amount_cop,method,idempotency_key,expires_at)
  values(v_order,'simulation','pending',v_subtotal,p_payment_method,p_idempotency_key,now()+interval '15 minutes') returning id,transaction_id into v_payment,v_transaction;
  insert into public.payment_events(payment_id,idempotency_key,event_type,previous_status,new_status,actor_id,reason)
  values(v_payment,p_idempotency_key,'created',null,'pending',p_user_id,'Transacción de demostración creada; no genera cobro real');
  insert into public.order_status_history(order_id,new_status,actor_id) values(v_order,'pending_payment',p_user_id);
  update public.carts set status='checked_out',updated_at=now() where id=v_cart;
  return jsonb_build_object('order_id',v_order,'transaction_id',v_transaction,'status','pending_payment','payment_status','pending','total_cop',v_subtotal,'currency','COP','duplicate',false);
end $$;
drop function if exists public.checkout_order(uuid,uuid);
drop function if exists public.checkout_order(uuid,uuid,uuid);

create or replace function public.start_simulated_payment(p_transaction_id uuid,p_actor_id uuid,p_idempotency_key uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_payment public.payments%rowtype;
begin
  select * into v_payment from public.payments where transaction_id=p_transaction_id for update;
  if not found then raise exception 'Transacción no encontrada'; end if;
  if exists(select 1 from public.payment_events where payment_id=v_payment.id and idempotency_key=p_idempotency_key) then
    return jsonb_build_object('transaction_id',p_transaction_id,'status',v_payment.status,'duplicate',true);
  end if;
  if v_payment.status in ('pending','processing') and v_payment.expires_at<=now() then
    perform public.resolve_simulated_payment(p_transaction_id,'expired',p_actor_id,p_idempotency_key,'La transacción superó el tiempo permitido');
    select * into v_payment from public.payments where id=v_payment.id;
    return jsonb_build_object('transaction_id',p_transaction_id,'status',v_payment.status,'duplicate',false);
  end if;
  if v_payment.status='pending' then
    update public.payments set status='processing',updated_at=now() where id=v_payment.id;
    insert into public.payment_events(payment_id,idempotency_key,event_type,previous_status,new_status,actor_id,reason)
    values(v_payment.id,p_idempotency_key,'processing','pending','processing',p_actor_id,'Procesamiento simulado iniciado');
    return jsonb_build_object('transaction_id',p_transaction_id,'status','processing','duplicate',false);
  end if;
  return jsonb_build_object('transaction_id',p_transaction_id,'status',v_payment.status,'duplicate',false);
end $$;

create or replace function public.resolve_simulated_payment(p_transaction_id uuid,p_result text,p_actor_id uuid,p_idempotency_key uuid,p_reason text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_payment public.payments%rowtype; v_order public.orders%rowtype; v_target public.payment_status; v_old public.payment_status; item record; v_reason text;
begin
  if p_result not in ('approved','rejected','cancelled','expired','pending') then raise exception 'Resultado simulado inválido'; end if;
  select * into v_payment from public.payments where transaction_id=p_transaction_id for update;
  if not found then raise exception 'Transacción no encontrada'; end if;
  if exists(select 1 from public.payment_events where payment_id=v_payment.id and idempotency_key=p_idempotency_key) then
    return jsonb_build_object('transaction_id',p_transaction_id,'status',v_payment.status,'order_id',v_payment.order_id,'amount_cop',v_payment.amount_cop,'duplicate',true);
  end if;
  select * into v_order from public.orders where id=v_payment.order_id for update;
  if v_payment.status not in ('pending','processing') then
    return jsonb_build_object('transaction_id',p_transaction_id,'status',v_payment.status,'order_id',v_order.id,'amount_cop',v_payment.amount_cop,'duplicate',true);
  end if;
  v_old:=v_payment.status;
  if v_payment.expires_at<=now() then p_result:='expired'; end if;
  if p_result='pending' then
    update public.payments set status='pending',updated_at=now() where id=v_payment.id;
    insert into public.payment_events(payment_id,idempotency_key,event_type,previous_status,new_status,actor_id,reason)
    values(v_payment.id,p_idempotency_key,'pending',v_old,'pending',p_actor_id,coalesce(p_reason,'El entorno de pruebas mantiene la transacción pendiente'));
    return jsonb_build_object('transaction_id',p_transaction_id,'status','pending','order_id',v_order.id,'amount_cop',v_payment.amount_cop,'duplicate',false);
  end if;
  v_target:=p_result::public.payment_status;
  v_reason:=coalesce(p_reason,'Resultado generado por el simulador del servidor');
  if v_payment.provider<>'simulation' or v_order.currency<>'COP' or v_payment.amount_cop<>v_order.total_cop then
    v_target:='rejected'; v_reason:='Importe o proveedor de demostración no coincide con el pedido';
  end if;
  if v_target='approved' then
    perform i.product_id from public.order_items oi join public.inventory i on i.product_id=oi.product_id
      where oi.order_id=v_order.id and oi.product_id is not null order by i.product_id for update of i;
    for item in select oi.product_id,oi.quantity,p.is_published,i.quantity_available from public.order_items oi
      join public.products p on p.id=oi.product_id join public.inventory i on i.product_id=p.id where oi.order_id=v_order.id order by oi.product_id loop
      if not item.is_published or item.quantity_available<item.quantity then v_target:='rejected'; v_reason:='Inventario insuficiente al aprobar el pago'; exit; end if;
    end loop;
  end if;
  if v_target='approved' then
    for item in select product_id,quantity from public.order_items where order_id=v_order.id and product_id is not null order by product_id loop
      perform public.apply_inventory_movement(item.product_id,-item.quantity,'sale','Pago simulado aprobado',p_actor_id,v_order.id);
    end loop;
    update public.payments set status='approved',updated_at=now() where id=v_payment.id;
    update public.orders set status='confirmed',payment_status='approved',updated_at=now() where id=v_order.id;
    insert into public.order_status_history(order_id,previous_status,new_status,actor_id) values(v_order.id,'pending_payment','confirmed',p_actor_id);
  else
    update public.payments set status=v_target,updated_at=now() where id=v_payment.id;
    update public.orders set status='cancelled',payment_status=v_target,updated_at=now() where id=v_order.id;
    insert into public.order_status_history(order_id,previous_status,new_status,actor_id) values(v_order.id,'pending_payment','cancelled',p_actor_id);
    if v_order.cart_id is not null then delete from public.cart_items where cart_id=v_order.cart_id; end if;
  end if;
  insert into public.payment_events(payment_id,idempotency_key,event_type,previous_status,new_status,actor_id,reason,metadata)
  values(v_payment.id,p_idempotency_key,v_target::text,v_old,v_target,p_actor_id,v_reason,jsonb_build_object('requested_scenario',p_result,'server_validated',true));
  return jsonb_build_object('transaction_id',p_transaction_id,'status',v_target,'order_id',v_order.id,'amount_cop',v_payment.amount_cop,'duplicate',false,'reason',v_reason);
end $$;

create or replace function public.cancel_simulated_payment(p_transaction_id uuid,p_actor_id uuid,p_idempotency_key uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin return public.resolve_simulated_payment(p_transaction_id,'cancelled',p_actor_id,p_idempotency_key,'Cancelada por el cliente'); end $$;

create or replace function public.expire_simulated_payments(p_limit integer default 100) returns integer
language plpgsql security definer set search_path = '' as $$
declare payment_row record; v_count integer:=0;
begin
  if p_limit<1 or p_limit>1000 then raise exception 'Límite de expiración inválido'; end if;
  for payment_row in select transaction_id from public.payments where status in ('pending','processing') and expires_at<=now() order by expires_at for update skip locked limit p_limit loop
    perform public.resolve_simulated_payment(payment_row.transaction_id,'expired',null,gen_random_uuid(),'Transacción expirada por tiempo'); v_count:=v_count+1;
  end loop;
  return v_count;
end $$;

revoke execute on function public.checkout_order(uuid,uuid,uuid,text) from public,anon,authenticated;
revoke execute on function public.start_simulated_payment(uuid,uuid,uuid) from public,anon,authenticated;
revoke execute on function public.resolve_simulated_payment(uuid,text,uuid,uuid,text) from public,anon,authenticated;
revoke execute on function public.cancel_simulated_payment(uuid,uuid,uuid) from public,anon,authenticated;
revoke execute on function public.expire_simulated_payments(integer) from public,anon,authenticated;
grant execute on function public.checkout_order(uuid,uuid,uuid,text),public.start_simulated_payment(uuid,uuid,uuid),
  public.resolve_simulated_payment(uuid,text,uuid,uuid,text),public.cancel_simulated_payment(uuid,uuid,uuid),
  public.expire_simulated_payments(integer) to service_role;

create or replace function public.sales_report(p_from timestamptz default null,p_to timestamptz default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('orders',count(*),'sales_cop',coalesce(sum(total_cop),0),'average_order_cop',coalesce(round(avg(total_cop)),0))
  from public.orders where payment_status in ('approved','succeeded') and (p_from is null or created_at>=p_from) and (p_to is null or created_at<p_to)
$$;
revoke execute on function public.sales_report(timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.sales_report(timestamptz,timestamptz) to service_role;
