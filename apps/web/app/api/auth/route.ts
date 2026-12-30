import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createSupabaseServerClient } from '../../../lib/supabase-server';

const email = z.string().trim().email().max(254).transform(v => v.toLowerCase());
const password = z.string().min(10).max(128);
const registerSchema = z.object({
  full_name: z.string().trim().min(2).max(120), email, phone: z.string().trim().regex(/^\+?[0-9\s()-]{7,24}$/),
  password, confirm_password: z.string(), accepted_terms: z.literal(true),
}).refine(v => v.password === v.confirm_password, { path: ['confirm_password'], message: 'Las contraseñas no coinciden.' });

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get('origin');
  return origin === request.nextUrl.origin;
}
function jsonError(message: string, status = 400) { return NextResponse.json({ error: message }, { status }); }
const attempts = new Map<string, { count: number; expiresAt: number }>();
function overLimit(request: NextRequest, action: string) {
  if (!['login', 'register', 'recover'].includes(action)) return false;
  const now = Date.now();
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'unknown';
  const key = `${action}:${ip}`;
  const current = attempts.get(key);
  const limits: Record<string, number> = { login: 8, register: 5, recover: 4 };
  if (!current || current.expiresAt <= now) { attempts.set(key, { count: 1, expiresAt: now + 15 * 60_000 }); return false; }
  current.count += 1;
  if (attempts.size > 10_000) for (const [entry, value] of attempts) if (value.expiresAt <= now) attempts.delete(entry);
  return current.count > limits[action];
}

export async function GET(request: NextRequest) {
  if (request.nextUrl.searchParams.get('action') !== 'session') return jsonError('Ruta no encontrada.', 404);
  try {
    if (!(process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL) || !(process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)) return jsonError('Falta configurar Supabase para usar la autenticacion.', 503);
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return NextResponse.json({ data: null }, { headers: { 'Cache-Control': 'no-store' } });
    return NextResponse.json({ data: { id: user.id, email: user.email, email_confirmed: !!user.email_confirmed_at } }, { headers: { 'Cache-Control': 'no-store' } });
  } catch { return jsonError('No fue posible validar la sesión.', 503); }
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return jsonError('Origen de solicitud no permitido.', 403);
  const action = request.nextUrl.searchParams.get('action');
  if (action && overLimit(request, action)) return jsonError('Demasiados intentos. Espera unos minutos e inténtalo de nuevo.', 429);
  try {
    if (!(process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL) || !(process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)) return jsonError('Falta configurar Supabase para usar la autenticacion.', 503);
    const supabase = await createSupabaseServerClient();
    const body = await request.json();
    if (action === 'register') {
      const parsed = registerSchema.safeParse(body);
      if (!parsed.success) return jsonError(parsed.error.issues[0].message);
      const input = parsed.data;
      const { error } = await supabase.auth.signUp({
        email: input.email, password: input.password,
        options: { emailRedirectTo: `${request.nextUrl.origin}/api/auth/callback?next=/profile`, data: { full_name: input.full_name, phone: input.phone, terms_accepted_at: new Date().toISOString() } },
      });
      if (error) return jsonError('No se pudo crear la cuenta. Verifica los datos e inténtalo de nuevo.', 400);
      return NextResponse.json({ message: 'Revisa tu correo para confirmar la cuenta.' }, { status: 201 });
    }
    if (action === 'login') {
      const parsed = z.object({ email, password: z.string().min(1).max(128) }).safeParse(body);
      if (!parsed.success) return jsonError('Correo o contraseña inválidos.');
      const { error } = await supabase.auth.signInWithPassword(parsed.data);
      if (error) return jsonError('Correo o contraseña inválidos.', 401);
      const { data: { user } } = await supabase.auth.getUser();
      const role = await getRole(user?.id);
      if (!role) { await supabase.auth.signOut(); return jsonError('No fue posible validar tus permisos. Inténtalo de nuevo.', 503); }
      return NextResponse.json({ data: { role } }, { headers: { 'Cache-Control': 'no-store' } });
    }
    if (action === 'recover') {
      const parsed = z.object({ email }).safeParse(body);
      if (!parsed.success) return jsonError('Ingresa un correo válido.');
      await supabase.auth.resetPasswordForEmail(parsed.data.email, { redirectTo: `${request.nextUrl.origin}/api/auth/callback?next=/restablecer` });
      return NextResponse.json({ message: 'Si el correo corresponde a una cuenta, recibirás instrucciones para recuperar el acceso.' });
    }
    if (action === 'password') {
      const parsed = z.object({ password, confirm_password: z.string() }).refine(v => v.password === v.confirm_password).safeParse(body);
      if (!parsed.success) return jsonError('La contraseña debe tener al menos 10 caracteres y ambas deben coincidir.');
      const { data: { user }, error: sessionError } = await supabase.auth.getUser();
      if (sessionError || !user) return jsonError('El enlace de recuperación no es válido o venció.', 401);
      const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
      if (error) return jsonError('No fue posible actualizar la contraseña.');
      await supabase.auth.signOut();
      return NextResponse.json({ message: 'Contraseña actualizada. Ingresa con tu nueva contraseña.' });
    }
    if (action === 'logout') {
      await supabase.auth.signOut();
      return NextResponse.json({ ok: true });
    }
    return jsonError('Ruta no encontrada.', 404);
  } catch { return jsonError('Solicitud inválida.', 400); }
}

async function getRole(userId?: string): Promise<'customer' | 'admin' | null> {
  if (!userId) return null;
  const tokenClient = await createSupabaseServerClient();
  const { data: { session } } = await tokenClient.auth.getSession();
  if (!session) return null;
  const response = await fetch(`${process.env.API_URL ?? 'http://localhost:4000'}/api/v1/me`, {
    headers: { Authorization: `Bearer ${session.access_token}` }, cache: 'no-store',
  });
  if (!response.ok) return null;
  const body = await response.json();
  return body.data?.role === 'admin' ? 'admin' : 'customer';
}
