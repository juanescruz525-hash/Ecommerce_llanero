import { createServerClient, type SetAllCookies } from '@supabase/ssr';
import { NextRequest, NextResponse } from 'next/server';

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const privateCustomer = path === '/profile' || path === '/cuenta' || path === '/my-orders' || path === '/checkout' || path.startsWith('/pago/');
  const privateAdmin = path === '/admin' || path.startsWith('/admin/');
  const authPage = path === '/login' || path === '/register' || path === '/acceso';
  if (!privateCustomer && !privateAdmin && !authPage) return NextResponse.next();

  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return privateCustomer || privateAdmin ? NextResponse.redirect(new URL('/login?error=configuration', request.url)) : NextResponse.next();
  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: ((values) => {
        values.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        values.forEach(({ name, value, options }) => response.cookies.set(name, value, {
          ...options, httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/',
        }));
      }) as SetAllCookies,
    },
  });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user && (privateCustomer || privateAdmin)) return NextResponse.redirect(new URL('/login', request.url));
  let role = 'customer';
  if (user) {
    const { data: { session } } = await supabase.auth.getSession();
    if (session) {
      try {
        const result = await fetch(`${process.env.API_URL ?? 'http://localhost:4000'}/api/v1/me`, { headers: { Authorization: `Bearer ${session.access_token}` }, cache: 'no-store' });
        if (result.ok) role = (await result.json()).data?.role === 'admin' ? 'admin' : 'customer';
      } catch { if (privateAdmin) return NextResponse.redirect(new URL('/login?error=unavailable', request.url)); }
    }
  }
  if (privateAdmin && role !== 'admin') return NextResponse.redirect(new URL(user ? '/profile?error=forbidden' : '/login', request.url));
  if (authPage && user) return NextResponse.redirect(new URL(role === 'admin' ? '/admin' : '/profile', request.url));
  return response;
}

export const config = { matcher: ['/login', '/register', '/acceso', '/profile', '/cuenta', '/my-orders', '/checkout', '/pago/:path*', '/admin/:path*'] };
