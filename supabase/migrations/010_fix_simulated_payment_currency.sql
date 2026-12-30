-- Fix approval validation to read currency from orders (payments has no currency column).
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

grant execute on function public.resolve_simulated_payment(uuid,text,uuid,uuid,text) to service_role;
