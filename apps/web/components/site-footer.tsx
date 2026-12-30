'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

export function SiteFooter() {
  const pathname = usePathname();
  if (pathname.startsWith('/admin')) return null;

  return (
    <footer className="site-footer">
      <div className="footer-ornament" aria-hidden="true">
        <span />
        <b>✦</b>
        <span />
      </div>
      <div className="footer-inner">
        <div className="footer-col-brand">
          <Link className="footer-brand" href="/">
            <span className="footer-brand-symbol" aria-hidden="true">R</span>
            Raíz Llanera
          </Link>
          <p>La cultura del llano, en cada detalle. Piezas inspiradas en la calma infinita de la sabana y los oficios de la Orinoquía colombiana.</p>
        </div>
        <div className="footer-links">
          <span className="footer-heading">Recorrido</span>
          <Link href="/">Inicio</Link>
          <Link href="/productos">Explorar colección</Link>
          <Link href="/cuenta">Mi cuenta</Link>
          <Link href="/carrito">Carrito</Link>
        </div>
        <div className="footer-origin">
          <span className="footer-heading">Origen</span>
          <strong>Villavicencio · Meta</strong>
          <small>Llanos Orientales, Colombia<br />Precios expresados en COP</small>
        </div>
      </div>
      <div className="footer-bottom">
        <span>© {new Date().getFullYear()} Raíz Llanera</span>
        <span>4°08′N · 73°38′W</span>
      </div>
    </footer>
  );
}
