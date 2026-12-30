export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const isFormData = typeof FormData !== 'undefined' && init.body instanceof FormData;
  const headers = new Headers(init.headers);
  if (isFormData) headers.delete('Content-Type');
  else if (!headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  const base = typeof window === 'undefined' ? `${process.env.API_URL ?? 'http://localhost:4000'}/api/v1` : '/api/backend';
  const response = await fetch(`${base}${path}`, {
    ...init, headers,
    credentials: 'same-origin',
  });
  const body = response.status === 204 ? null : await response.json();
  if (!response.ok) throw new Error(body?.error ?? 'No fue posible completar la solicitud');
  return body as T;
}
export async function currentSession(): Promise<{ id: string; email: string; email_confirmed: boolean } | null> {
  const response = await fetch('/api/auth?action=session', { credentials: 'same-origin', cache: 'no-store' });
  if (!response.ok) return null;
  return (await response.json()).data;
}
export async function logout(): Promise<void> {
  await fetch('/api/auth?action=logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: '{}' });
}
export const money = (value: number) => new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(value);
