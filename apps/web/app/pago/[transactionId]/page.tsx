'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { api, currentSession, money } from '../../../lib/api';

type PaymentStatus = 'pending'|'processing'|'approved'|'rejected'|'cancelled'|'expired'|'succeeded';
type Method = 'card_credit'|'card_debit'|'pse'|'bank_transfer';
type Payment = { transaction_id:string; order_id:string; status:PaymentStatus; method:Method; provider:'simulation'; amount_cop:number; reference:string; expires_at:string; created_at:string; order:{id:string;status:string;total_cop:number}; events:{event_type:string;new_status:string;reason:string|null;created_at:string}[] };
type Config = { methods:{id:Method;label:string}[]; test_scenarios_enabled:boolean; default_result:string; expires_in_minutes:number; simulated_only:boolean };
const statusLabels:Record<string,string>={pending:'Pendiente',processing:'Procesando',approved:'Aprobado',succeeded:'Aprobado',rejected:'Rechazado',cancelled:'Cancelado',expired:'Expirado'};
const methodLabels:Record<string,string>={card_credit:'Tarjeta de crédito',card_debit:'Tarjeta débito',pse:'PSE',bank_transfer:'Transferencia bancaria'};
const outcomeLabels:Record<string,string>={approved:'Aprobado',rejected:'Rechazado',cancelled:'Cancelado',expired:'Expirado',pending:'Mantener pendiente'};
const statusCopy:Record<string,string>={pending:'La transacción está pendiente. Puedes continuar la simulación antes de que expire.',processing:'El simulador está procesando la transacción.',approved:'El servidor aprobó el pago de demostración y confirmó el pedido.',succeeded:'El servidor aprobó el pago de demostración y confirmó el pedido.',rejected:'El pago simulado fue rechazado. No se descontó inventario.',cancelled:'Cancelaste el pago de demostración. No se descontó inventario.',expired:'La transacción venció. No se descontó inventario.'};

export default function PaymentGatewayPage() {
  const params = useParams<{transactionId:string}>();
  const transactionId = params.transactionId;
  const [payment,setPayment]=useState<Payment|null>(null),[config,setConfig]=useState<Config|null>(null),[scenario,setScenario]=useState('approved'),[busy,setBusy]=useState(true),[working,setWorking]=useState(false),[error,setError]=useState('');
  const load = useCallback(async () => {
    setError('');
    try {
      const result=await api<{data:Payment}>(`/payments/${transactionId}`);
      setPayment(result.data);
      if (['approved','succeeded','rejected','cancelled','expired'].includes(result.data.status)) sessionStorage.removeItem('raiz-llanera-checkout-key');
    } catch(e) { setError((e as Error).message); }
    finally { setBusy(false); }
  },[transactionId]);
  useEffect(()=>{currentSession().then(async session=>{if(!session){location.assign('/login');return;}try{setConfig((await api<{data:Config}>('/payments/config')).data);}catch(e){setError((e as Error).message);}await load();});},[load]);

  async function process() {
    if (!payment) return;
    setError('');setWorking(true);
    try {
      const started=await api<{data:{status:PaymentStatus}}>(`/payments/${transactionId}/process`,{method:'POST',body:JSON.stringify({idempotency_key:crypto.randomUUID()})});
      setPayment(current=>current?{...current,status:started.data.status}:current);
      await new Promise(resolve=>setTimeout(resolve,500));
      const result=await api<{data:{status:PaymentStatus}}>(`/payments/${transactionId}/resolve`,{method:'POST',body:JSON.stringify({idempotency_key:crypto.randomUUID(),...(config?.test_scenarios_enabled?{scenario}:{})})});
      setPayment(current=>current?{...current,status:result.data.status}:current);
      await load();
    } catch(e) { setError((e as Error).message); }
    finally { setWorking(false); }
  }
  async function cancel() {
    if (!payment) return;
    setError('');setWorking(true);
    try { await api(`/payments/${transactionId}/cancel`,{method:'POST',body:JSON.stringify({idempotency_key:crypto.randomUUID()})}); await load(); }
    catch(e) { setError((e as Error).message); }
    finally { setWorking(false); }
  }
  if (busy) return <section className="container section"><div className="loading-state"><span className="loading-spinner"/>Cargando pasarela de demostración…</div></section>;
  if (!payment) return <section className="container section"><div className="notice error" role="alert">{error||'No se encontró la transacción.'}</div><Link className="button" href="/my-orders">Ir a mis pedidos</Link></section>;
  const terminal=['approved','succeeded','rejected','cancelled','expired'].includes(payment.status);
  return <section className="container payment-page">
    <div className="page-heading"><div><div className="eyebrow">Entorno de demostración</div><h1>Pasarela de pagos simulada</h1></div><span className="page-heading-note">Sin cobros reales</span></div>
    <div className="payment-demo-banner" role="note"><strong>Pago ficticio</strong><span>Esta pantalla no se conecta con bancos ni procesa dinero. No ingreses números de tarjeta, CVV ni credenciales bancarias.</span></div>
    {error&&<div className="notice error" role="alert">{error}</div>}
    <div className="payment-gateway-layout"><div className="panel payment-gateway-card">
      <div className="payment-gateway-brand"><span className="brand-symbol">R</span><div><strong>Raíz Llanera</strong><small>Simulador de transacciones</small></div><span className="payment-lock">DEMO</span></div>
      <div className="payment-amount"><span>Importe de prueba</span><strong>{money(payment.amount_cop)}</strong></div>
      <div className="payment-detail"><span>Método</span><strong>{methodLabels[payment.method]??payment.method}</strong></div>
      <div className="payment-detail"><span>Referencia simulada</span><strong>{payment.reference}</strong></div>
      <div className="payment-detail"><span>Transacción</span><code>{payment.transaction_id}</code></div>
      <div className="payment-detail"><span>Vence</span><strong>{new Date(payment.expires_at).toLocaleString('es-CO')}</strong></div>
      <div className={`payment-status payment-status-${payment.status}`} role="status"><span className="payment-status-dot"/><strong>{statusLabels[payment.status]??payment.status}</strong><span>{statusCopy[payment.status]??'Estado actualizado por el servidor.'}</span></div>
      {!terminal&&config?.test_scenarios_enabled&&<label className="payment-scenario">Escenario de prueba<select className="field" value={scenario} onChange={e=>setScenario(e.target.value)}>{Object.entries(outcomeLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select><small>La selección solo indica al simulador qué escenario reproducir. El servidor genera y registra el resultado.</small></label>}
      {!terminal&&<div className="payment-actions"><button className="button" disabled={working} onClick={()=>void process()}>{working?<><span className="loading-spinner"/> Procesando…</>:payment.status==='pending'?'Ejecutar simulación':'Continuar simulación'} <span>↗</span></button><button className="button secondary" disabled={working} onClick={()=>void cancel()}>Cancelar pago</button></div>}
      {terminal&&<div className="payment-actions"><Link className="button" href="/my-orders">Ver pedido y estado <span>↗</span></Link><Link className="button secondary" href="/productos">Volver a la tienda</Link></div>}
    </div>
    <aside className="panel payment-side"><div className="eyebrow">Pedido</div><h2>{payment.order.id}</h2><p>El resultado solo se considera válido después de la verificación del servidor.</p><div className="summary-line"><span>Total del pedido</span><strong>{money(payment.order.total_cop)}</strong></div><div className="section-heading"><h3>Registro de eventos</h3></div><div className="payment-events">{payment.events.map((event,index)=><div className="payment-event" key={`${event.created_at}-${index}`}><span className="tracking-dot">{index+1}</span><div><strong>{statusLabels[event.new_status]??event.event_type}</strong><time>{new Date(event.created_at).toLocaleString('es-CO')}</time>{event.reason&&<small>{event.reason}</small>}</div></div>)}</div></aside></div>
  </section>;
}
