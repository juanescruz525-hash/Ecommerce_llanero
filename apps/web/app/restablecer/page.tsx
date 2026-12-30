'use client';

import Link from 'next/link';
import { useState } from 'react';

export default function ResetPage() {
  const [password, setPassword] = useState(''), [confirm, setConfirm] = useState(''), [message, setMessage] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setError(''); setMessage(''); setBusy(true);
    try {
      const response = await fetch('/api/auth?action=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify({ password, confirm_password: confirm }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? 'No fue posible cambiar la contraseña.');
      setMessage(result.message);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return <section className="reset-page"><form className="reset-card" onSubmit={submit}><div className="eyebrow">Seguridad de la cuenta</div><h1>Nueva contraseña</h1><p>Elige una contraseña de al menos 10 caracteres para volver a tu cuenta.</p>{error && <div className="notice error" role="alert">{error}</div>}{message && <div className="notice" role="status">{message}</div>}<label htmlFor="new-password">Contraseña nueva</label><input id="new-password" className="field" type="password" autoComplete="new-password" minLength={10} required value={password} onChange={e => setPassword(e.target.value)} /><label htmlFor="new-password-confirm">Confirmar contraseña</label><input id="new-password-confirm" className="field" type="password" autoComplete="new-password" minLength={10} required value={confirm} onChange={e => setConfirm(e.target.value)} /><button className="button" disabled={busy}>{busy ? 'Guardando…' : 'Guardar contraseña'} <span>↗</span></button>{message && <p><Link className="text-link" href="/login">Ir a ingresar <span>↗</span></Link></p>}</form></section>;
}
