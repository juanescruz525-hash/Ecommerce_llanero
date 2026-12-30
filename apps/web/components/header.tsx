'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { currentSession, logout as logoutSession } from '../lib/api';

export function Header() {
  const pathname = usePathname();
  const [email, setEmail] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const isAdmin = pathname.startsWith('/admin');

  useEffect(() => {
    currentSession().then(session => {
      setEmail(session?.email ?? null);
      setReady(true);
    });
  }, []);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  async function logout() {
    await logoutSession();
    window.location.assign('/');
  }

  if (isAdmin) {
    return (
      <header className="admin-topbar">
        <Link href="/admin" className="admin-brand">
          <span className="admin-mark">R</span>
          <span>
            RAÍZ<span className="admin-brand-light"> / OPERACIONES</span>
          </span>
        </Link>
        <div className="admin-top-actions">
          <span className="admin-online">
            <i aria-hidden="true" />
            Panel administrativo
          </span>
          {email && <span className="admin-email">{email}</span>}
          <Link href="/" className="admin-store-link">
            Ver tienda ↗
          </Link>
          <button className="admin-logout" onClick={logout}>
            Cerrar sesión
          </button>
        </div>
      </header>
    );
  }

  return (
    <>
      <div className="announcement">
        <span>Oficios, historias y objetos con raíz llanera</span>
        <span>
          Hecho en Colombia <b>·</b> Orinoquía <b>·</b> Precios en COP
        </span>
      </div>
      <header className={`site-header${scrolled ? ' is-scrolled' : ''}`}>
        <Link className="brand" href="/" aria-label="Raíz Llanera, inicio">
          <span className="brand-symbol" aria-hidden="true">
            R
          </span>
          <span className="brand-copy">
            Raíz Llanera
            <span>TIENDA COLOMBIANA</span>
          </span>
        </Link>
        <button
          className={`mobile-menu-toggle${menuOpen ? ' is-open' : ''}`}
          aria-label={menuOpen ? 'Cerrar menú' : 'Abrir menú'}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen(!menuOpen)}
        >
          <span />
          <span />
          <span />
        </button>
        <nav className={menuOpen ? 'store-nav is-open' : 'store-nav'} aria-label="Navegación principal">
          <Link className={pathname === '/' ? 'active' : ''} href="/">
            Inicio
          </Link>
          <Link className={pathname.startsWith('/productos') ? 'active' : ''} href="/productos">
            Colección
          </Link>
          <Link className={pathname === '/carrito' ? 'active' : ''} href="/carrito">
            Carrito <span className="nav-arrow">↗</span>
          </Link>
          {!ready ? (
            <span className="nav-loading" aria-label="Cargando sesión" />
          ) : email ? (
            <>
              <Link className={pathname === '/cuenta' ? 'active' : ''} href="/cuenta">
                Mi cuenta
              </Link>
              <button className="nav-button" onClick={logout}>
                Salir
              </button>
            </>
          ) : (
            <Link className="nav-login" href="/acceso">
              Ingresar <span>→</span>
            </Link>
          )}
        </nav>
      </header>
    </>
  );
}
