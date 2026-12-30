'use client';

import { useEffect, useState } from 'react';

type Mode = 'login' | 'register' | 'recover';
const copy: Record<Mode, { title: string; intro: string; button: string }> = {
  login: { title: 'Qué bueno verte.', intro: 'Ingresa a tu cuenta para continuar tu recorrido.', button: 'Ingresar a mi cuenta' },
  register: { title: 'Comienza tu camino.', intro: 'Crea una cuenta para guardar tus direcciones y seguir tus pedidos.', button: 'Crear mi cuenta' },
  recover: { title: 'Volvamos a entrar.', intro: 'Te enviaremos las instrucciones para recuperar el acceso a tu cuenta.', button: 'Enviar instrucciones' },
};
export default function AccessPage() {
  const [mode, setMode] = useState<Mode>('login'), [email, setEmail] = useState(''), [password, setPassword] = useState(''), [confirm, setConfirm] = useState(''), [name, setName] = useState(''), [phone, setPhone] = useState(''), [terms, setTerms] = useState(false), [message, setMessage] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { const requested = new URLSearchParams(location.search).get('mode'); if (requested === 'register') setMode('register'); }, []);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setError(''); setMessage(''); setBusy(true);
    try {
      const action = mode === 'recover' ? 'recover' : mode;
      const payload = mode === 'register' ? { full_name: name, email, phone, password, confirm_password: confirm, accepted_terms: terms } : mode === 'recover' ? { email } : { email, password };
      const response = await fetch(`/api/auth?action=${action}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(payload) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? 'No fue posible completar la solicitud.');
      if (mode === 'login') { location.assign(result.data?.role === 'admin' ? '/admin' : '/profile'); return; }
      setMessage(result.message);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return <section className="auth-layout"><aside className="auth-aside"><span className="auth-aside-mark">RAÍZ LLANERA · COLOMBIA</span><div><h1>Tu historia<br />también tiene <em>raíz.</em></h1><p>Entra a tu espacio y mantén cerca cada pieza que te conecta con el llano.</p></div><span className="auth-aside-mark">CULTURA · OFICIO · ORIGEN</span></aside><div className="auth-form-wrap"><form className="auth-form" onSubmit={submit}><div className="eyebrow">Área personal</div><h2>{copy[mode].title}</h2><p className="auth-form-intro">{copy[mode].intro}</p>{error && <div className="notice error form-error" role="alert">{error}</div>}{message && <div className="notice form-success" role="status">{message}</div>}
    {mode === 'register' && <><label htmlFor="full-name">Nombre completo</label><input className="field" id="full-name" autoComplete="name" required minLength={2} maxLength={120} value={name} onChange={e => setName(e.target.value)} /><label htmlFor="phone">Teléfono</label><input className="field" id="phone" type="tel" autoComplete="tel" required minLength={7} maxLength={24} value={phone} onChange={e => setPhone(e.target.value)} /></>}
    <label htmlFor="email">Correo electrónico</label><input className="field" id="email" type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} />
    {mode !== 'recover' && <><label htmlFor="password">Contraseña</label><input className="field" id="password" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={mode === 'register' ? 10 : 1} required value={password} onChange={e => setPassword(e.target.value)} />{mode === 'register' && <><label htmlFor="confirm">Confirmar contraseña</label><input className="field" id="confirm" type="password" autoComplete="new-password" minLength={10} required value={confirm} onChange={e => setConfirm(e.target.value)} /><label className="terms-check"><input type="checkbox" required checked={terms} onChange={e => setTerms(e.target.checked)} /> Acepto los términos y condiciones y la política de tratamiento de datos.</label></>}</>}
    <button className="button" disabled={busy}>{busy ? <><span className="loading-spinner" aria-hidden="true" /> Procesando…</> : <>{copy[mode].button}<span aria-hidden="true">↗</span></>}</button><div className="auth-switches">{mode === 'login' && <button className="auth-switch" type="button" onClick={() => { setMode('recover'); setMessage(''); setError(''); }}>¿Olvidaste tu contraseña?</button>}{mode !== 'login' && <button className="auth-switch" type="button" onClick={() => { setMode('login'); setMessage(''); setError(''); }}>Volver a ingresar</button>}{mode !== 'register' && <button className="auth-switch" type="button" onClick={() => { setMode('register'); setMessage(''); setError(''); }}>¿Aún no tienes cuenta? Crear una</button>}{mode === 'login' && <button className="auth-switch" type="button" onClick={() => { setMode('register'); setMessage(''); setError(''); }}>Crear una cuenta</button>}</div></form></div></section>;
}
