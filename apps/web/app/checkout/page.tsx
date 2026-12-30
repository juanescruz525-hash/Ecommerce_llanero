'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, currentSession, money } from '../../lib/api';

type Address = { id: string; recipient: string; line1: string; line2?: string | null; instructions?: string | null; city: string; department: string; phone: string; is_default: boolean };
type CartItem = { id: string; quantity: number; products: { name: string; slug?: string; price_cop: number; status?: string; inventory?: { quantity_available: number }[] } };
type CartData = { items: CartItem[]; subtotal_cop: number; shipping_cop: number; total_cop: number; currency: 'COP' };
type Profile = { id: string; full_name: string; phone: string | null };
const steps = ['Revisión del carrito', 'Comprador', 'Entrega', 'Productos', 'Total', 'Pago', 'Confirmación'];
const blankAddress = { recipient: '', phone: '', department: '', city: '', line1: '', line2: '', instructions: '' };
const KEY_NAME = 'raiz-llanera-checkout-key';

export default function Checkout() {
  const [profile, setProfile] = useState<Profile | null>(null), [addresses, setAddresses] = useState<Address[]>([]), [cart, setCart] = useState<CartData | null>(null);
  const [addressId, setAddressId] = useState(''), [form, setForm] = useState(blankAddress), [step, setStep] = useState(1);
  const [busy, setBusy] = useState(true), [saving, setSaving] = useState(false), [placing, setPlacing] = useState(false), [error, setError] = useState(''), [message, setMessage] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'card_credit'|'card_debit'|'pse'|'bank_transfer'>('card_credit');

  useEffect(() => {
    currentSession().then(async session => {
      if (!session) { location.assign('/login'); return; }
      try {
        const [p, a, c] = await Promise.all([
          api<{ data: Profile }>('/me'), api<{ data: Address[] }>('/me/addresses'), api<{ data: CartData }>('/cart'),
        ]);
        setProfile(p.data); setAddresses(a.data); setCart(c.data); setAddressId(a.data.find(x => x.is_default)?.id ?? a.data[0]?.id ?? '');
        setForm({ ...blankAddress, recipient: p.data.full_name, phone: p.data.phone ?? '' });
      } catch (e) { setError((e as Error).message); }
      finally { setBusy(false); }
    });
  }, []);

  async function saveBuyer(e: React.FormEvent) {
    e.preventDefault(); if (!profile) return;
    setError(''); setMessage(''); setSaving(true);
    try {
      const result = await api<{ data: Profile }>('/me', { method: 'PATCH', body: JSON.stringify({ full_name: profile.full_name, phone: profile.phone }) });
      setProfile(result.data); setForm(current => ({ ...current, recipient: result.data.full_name, phone: result.data.phone ?? '' })); setMessage('Información del comprador guardada.'); setStep(3);
    } catch (e) { setError((e as Error).message); }
    finally { setSaving(false); }
  }

  async function addAddress(e: React.FormEvent) {
    e.preventDefault(); setError(''); setSaving(true);
    try {
      const result = await api<{ data: Address }>('/me/addresses', { method: 'POST', body: JSON.stringify({ ...form, is_default: addresses.length === 0 }) });
      setAddresses(current => [...current, result.data]); setAddressId(result.data.id); setMessage('Dirección guardada.');
    } catch (e) { setError((e as Error).message); }
    finally { setSaving(false); }
  }

  function checkoutKey() {
    let key = sessionStorage.getItem(KEY_NAME);
    if (!key) { key = crypto.randomUUID(); sessionStorage.setItem(KEY_NAME, key); }
    return key;
  }
  async function placeOrder() {
    if (!addressId) { setError('Selecciona una dirección antes de confirmar.'); setStep(3); return; }
    setError(''); setMessage(''); setPlacing(true);
    try {
      const result = await api<{ data: { order_id: string; transaction_id: string; total_cop: number; duplicate?: boolean } }>('/checkout', {
        method: 'POST', body: JSON.stringify({ address_id: addressId, payment_method: paymentMethod, idempotency_key: checkoutKey() }),
      });
      location.assign(`/pago/${result.data.transaction_id}`);
    } catch (e) { setError((e as Error).message); }
    finally { setPlacing(false); }
  }

  if (busy) return <section className="container section"><div className="loading-state"><span className="loading-spinner"/>Cargando tu compra…</div></section>;
  if (!cart?.items.length) return <section className="container section"><div className="empty"><span className="empty-mark">R</span><h1>Tu carrito está vacío.</h1><p>Agrega productos disponibles antes de iniciar el checkout.</p><Link className="button" href="/productos">Ver colección <span>↗</span></Link></div></section>;

  const selectedAddress = addresses.find(address => address.id === addressId);
  return <section className="container section">
    <div className="page-heading"><div><div className="eyebrow">Checkout · COP</div><h1>Finalizar compra</h1></div><span className="page-heading-note">Etapa {step} de 7</span></div>
    <nav className="checkout-progress" aria-label="Etapas de compra">{steps.map((label, index) => <button key={label} type="button" className={step === index + 1 ? 'active' : step > index + 1 ? 'complete' : ''} aria-current={step === index + 1 ? 'step' : undefined} onClick={() => { if (index + 1 < step) { setError(''); setStep(index + 1); } }}><span>{index + 1}</span>{label}</button>)}</nav>
    {error && <div className="notice error" role="alert">{error}</div>}{message && <div className="notice" role="status">{message}</div>}
    <div className="checkout-layout"><div className="checkout-column">
      {step === 1 && <section className="panel"><div className="checkout-step"><span>1</span><h2>Revisión del carrito</h2></div><div className="checkout-items">{cart.items.map(item => <div className="checkout-item" key={item.id}><span><Link href={`/productos/${item.products.slug ?? ''}`}>{item.products.name}</Link> <strong>× {item.quantity}</strong></span><span>{money(item.products.price_cop * item.quantity)}</span></div>)}</div><p className="muted">Precios y cantidades son una vista actual. El servidor volverá a verificarlos al confirmar.</p><button className="button" onClick={() => { setError(''); setStep(2); }}>Continuar con mis datos <span>↗</span></button></section>}
      {step === 2 && profile && <form className="panel" onSubmit={saveBuyer}><div className="checkout-step"><span>2</span><h2>Información del comprador</h2></div><label htmlFor="buyer-name">Nombre completo</label><input id="buyer-name" className="field" autoComplete="name" minLength={2} maxLength={120} required value={profile.full_name} onChange={e => setProfile({ ...profile, full_name: e.target.value })}/><label htmlFor="buyer-phone">Teléfono de contacto</label><input id="buyer-phone" className="field" type="tel" autoComplete="tel" minLength={7} maxLength={30} required value={profile.phone ?? ''} onChange={e => setProfile({ ...profile, phone: e.target.value })}/><p className="muted">Estos datos quedarán en tu perfil. El destinatario y teléfono de entrega se guardan en la dirección del pedido.</p><button className="button" disabled={saving}>{saving ? 'Guardando…' : 'Continuar a la entrega'} <span>↗</span></button></form>}
      {step === 3 && <section className="panel"><div className="checkout-step"><span>3</span><h2>Dirección de entrega</h2></div>{addresses.map(address => <label className="address-option" key={address.id}><input type="radio" name="checkout-address" value={address.id} checked={addressId === address.id} onChange={() => setAddressId(address.id)}/><span><strong>{address.recipient} · {address.phone}</strong>{address.line1}{address.line2 ? `, ${address.line2}` : ''}<br/>{address.city}, {address.department}{address.instructions ? <><br/><small>Indicaciones: {address.instructions}</small></> : null}</span></label>)}<details className="address-form"><summary>Agregar otra dirección</summary><form onSubmit={addAddress}><div className="address-form-grid">{([
        ['recipient','Nombre del destinatario','text'],['phone','Teléfono','tel'],['department','Departamento','text'],['city','Municipio','text'],['line1','Dirección','text'],['line2','Apartamento / complemento','text'],['instructions','Indicaciones adicionales','text'],
      ] as const).map(([key,label,type]) => <label key={key}>{label}<input className="field" type={type} required={['recipient','phone','department','city','line1'].includes(key)} maxLength={key === 'instructions' ? 500 : 240} autoComplete={key === 'recipient' ? 'name' : key === 'phone' ? 'tel' : key === 'line1' ? 'street-address' : undefined} value={form[key]} onChange={e => setForm({ ...form, [key]: e.target.value })}/></label>)}</div><button className="button button-outline" disabled={saving}>{saving ? 'Guardando…' : 'Guardar dirección'}</button></form></details>{!addresses.length && <p className="muted">Agrega una dirección para continuar.</p>}<button className="button" disabled={!addressId} onClick={() => { setError(''); setStep(4); }}>Revisar productos <span>↗</span></button></section>}
      {step === 4 && <section className="panel"><div className="checkout-step"><span>4</span><h2>Resumen de productos</h2></div>{cart.items.map(item => <div className="checkout-item" key={item.id}><span>{item.products.name} <strong>× {item.quantity}</strong></span><span>{money(item.products.price_cop * item.quantity)}</span></div>)}<div className="admin-order-detail"><strong>Entrega a</strong><p>{selectedAddress?.recipient} · {selectedAddress?.phone}<br/>{selectedAddress?.line1}{selectedAddress?.line2 ? `, ${selectedAddress.line2}` : ''}<br/>{selectedAddress?.city}, {selectedAddress?.department}</p></div><button className="button" onClick={() => setStep(5)}>Ver total <span>↗</span></button></section>}
      {step === 5 && <section className="panel"><div className="checkout-step"><span>5</span><h2>Total de compra</h2></div><div className="summary-line"><span>Subtotal calculado por el servidor</span><strong>{money(cart.subtotal_cop)}</strong></div><div className="summary-line"><span>Envío</span><strong>{money(cart.shipping_cop)}</strong></div><div className="summary-total"><span>Total</span><strong>{money(cart.total_cop)}</strong></div><p className="muted">El total definitivo se recalcula con los precios vigentes dentro de la transacción de confirmación.</p><button className="button" onClick={() => setStep(6)}>Elegir pago <span>↗</span></button></section>}
      {step === 6 && <section className="panel"><div className="checkout-step"><span>6</span><h2>Método de pago simulado</h2></div>{([['card_credit','Tarjeta de crédito'],['card_debit','Tarjeta débito'],['pse','PSE'],['bank_transfer','Transferencia bancaria']] as const).map(([value,label])=><label className="address-option" key={value}><input type="radio" name="payment-method" checked={paymentMethod===value} onChange={()=>setPaymentMethod(value)}/><span><strong>{label}</strong><br/>Modo de demostración, sin datos ni credenciales financieras.</span></label>)}<p className="muted">No ingreses número de tarjeta, CVV ni claves bancarias.</p><button className="button" onClick={() => setStep(7)}>Revisar y confirmar <span>↗</span></button></section>}
      {step === 7 && <section className="panel"><div className="checkout-step"><span>7</span><h2>Crear transacción de prueba</h2></div><p>Se generará una transacción simulada por <strong>{money(cart.total_cop)}</strong> con el método seleccionado.</p><p className="muted">El pedido quedará pendiente. Las existencias solo se descuentan cuando el servidor valida el resultado aprobado.</p><button className="button checkout-confirm" disabled={placing || !addressId} onClick={() => void placeOrder()}>{placing ? <><span className="loading-spinner"/> Creando transacción…</> : <>Continuar a la pasarela simulada <span>↗</span></>}</button></section>}
    </div>
    <aside className="panel cart-summary"><h2>Resumen</h2><div className="summary-line"><span>{cart.items.length} productos</span><span>{money(cart.subtotal_cop)}</span></div><div className="summary-line"><span>Envío</span><span>{money(cart.shipping_cop)}</span></div><div className="summary-total"><span>Total estimado</span><strong>{money(cart.total_cop)}</strong></div><p className="cart-summary-note">Las existencias, precios y total finales se verifican en PostgreSQL al confirmar.</p></aside></div>
  </section>;
}
