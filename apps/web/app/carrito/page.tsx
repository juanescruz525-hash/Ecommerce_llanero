'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, currentSession, money } from '../../lib/api';
import { StorageImage } from '../../components/storage-image';

type Item = { id: string; product_id: string; quantity: number; products: { name: string; slug: string; price_cop: number; status: string; inventory: { quantity_available: number }[] | { quantity_available: number } | null; product_images?: { storage_path: string; is_primary: boolean }[] } };
type Cart = { id?: string; items: Item[]; subtotal_cop: number; shipping_cop: number; total_cop: number; currency: 'COP' };
const emptyCart: Cart = { items: [], subtotal_cop: 0, shipping_cop: 0, total_cop: 0, currency: 'COP' };
const availableStock = (item: Item) => Array.isArray(item.products.inventory) ? item.products.inventory[0]?.quantity_available ?? 0 : item.products.inventory?.quantity_available ?? 0;
export default function CartPage() {
  const [cart, setCart] = useState<Cart>(emptyCart), [error, setError] = useState(''), [busy, setBusy] = useState(true), [logged, setLogged] = useState(false), [saving, setSaving] = useState(false), [drafts, setDrafts] = useState<Record<string, string>>({});
  async function load() {
    if (!(await currentSession())) { setBusy(false); return; }
    setLogged(true);
    try { setCart((await api<{ data: Cart }>('/cart')).data); setDrafts({}); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  useEffect(() => { void load(); }, []);
  async function update(id: string, quantity: number) {
    setError(''); setSaving(true);
    try { await api(`/cart/items/${id}`, { method: 'PATCH', body: JSON.stringify({ quantity }) }); await load(); }
    catch (e) { setError((e as Error).message); }
    finally { setSaving(false); }
  }
  async function remove(id: string) {
    setError(''); setSaving(true);
    try { await api(`/cart/items/${id}`, { method: 'DELETE' }); await load(); }
    catch (e) { setError((e as Error).message); }
    finally { setSaving(false); }
  }
  const hasUnavailableQuantity = cart.items.some(item => item.quantity > availableStock(item));
  return <section className="container cart-page">
    <div className="page-heading"><div><div className="eyebrow">Tu selección</div><h1>El carrito</h1></div><div className="page-heading-note">{cart.items.length} {cart.items.length === 1 ? 'pieza' : 'piezas'}</div></div>
    {error && <div className="notice error" role="alert">{error}</div>}
    {busy ? <div className="loading-state"><span className="loading-spinner" /> Cargando tu selección…</div> : !logged ? <div className="empty"><span className="empty-mark">R</span><h3>Ingresa para ver tu carrito.</h3><p>Al iniciar sesión podrás consultar y administrar las piezas que agregaste.</p><Link className="button" href="/login">Ingresar a mi cuenta <span>↗</span></Link></div> : cart.items.length ? <div className="cart-layout">
      <div className="panel"><div className="panel-heading"><h2>Tu selección</h2><span className="panel-kicker">Precios vigentes · COP</span></div>
        {cart.items.map(item => {
          const image = item.products.product_images?.find(x => x.is_primary) ?? item.products.product_images?.[0];
          const imageUrl = image && process.env.NEXT_PUBLIC_SUPABASE_URL ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/product-images/${image.storage_path}` : null;
          const stock = availableStock(item);
          return <div className="cart-item" key={item.id}>
            <div className="cart-item-art"><StorageImage src={imageUrl} alt={item.products.name} variant="cart" decorative /></div>
            <div><Link className="cart-item-name" href={`/productos/${item.products.slug}`}>{item.products.name}</Link><div className="cart-item-meta">{stock > 0 ? `${stock} disponibles` : 'Agotado'}</div></div>
            <div className="cart-item-price">{money(item.products.price_cop)}</div>
            <div className="cart-item-quantity"><label className="sr-only" htmlFor={`qty-${item.id}`}>Cantidad de {item.products.name}</label><input id={`qty-${item.id}`} className="cart-quantity" type="number" min="1" max={stock} value={drafts[item.id] ?? String(item.quantity)} disabled={saving || stock < 1} onChange={e => setDrafts(current => ({ ...current, [item.id]: e.target.value }))} onBlur={e => { const quantity = Number(e.target.value); if (Number.isInteger(quantity) && quantity >= 1 && quantity <= stock) { if (quantity !== item.quantity) void update(item.id, quantity); else setDrafts(current => { const next = { ...current }; delete next[item.id]; return next; }); } else { setDrafts(current => { const next = { ...current }; delete next[item.id]; return next; }); setError(`La cantidad de ${item.products.name} debe estar entre 1 y ${stock}.`); } }} /></div>
            <button className="cart-remove" disabled={saving} onClick={() => void remove(item.id)} aria-label={`Quitar ${item.products.name} del carrito`}>Quitar</button>
          </div>;
        })}
        <Link className="back-link" href="/productos">← Seguir explorando la colección</Link>
      </div>
      <aside className="panel cart-summary"><h2>Resumen</h2><div className="summary-line"><span>Subtotal</span><span>{money(cart.subtotal_cop)}</span></div><div className="summary-line"><span>Envío</span><span>{money(cart.shipping_cop)}</span></div><div className="summary-total"><span>Total</span><strong>{money(cart.total_cop)}</strong></div>
        <Link className="button" aria-disabled={hasUnavailableQuantity} href="/checkout" onClick={e => { if (hasUnavailableQuantity) e.preventDefault(); }}>Continuar al checkout <span>↗</span></Link>
        {hasUnavailableQuantity && <p className="notice error" role="status">Actualiza las cantidades para que no superen las existencias.</p>}
        <p className="cart-summary-note">Precios y existencias se consultan otra vez al confirmar el pedido.</p>
      </aside>
    </div> : <div className="empty"><span className="empty-mark">R</span><h3>Tu recorrido empieza aquí.</h3><p>Aún no agregaste piezas. Explora la colección y encuentra algo con raíz.</p><Link className="button" href="/productos">Explorar colección <span>↗</span></Link></div>}
  </section>;
}
