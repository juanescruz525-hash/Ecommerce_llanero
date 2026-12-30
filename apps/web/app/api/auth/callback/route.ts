import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '../../../../lib/supabase-server';

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get('code');
  const nextPath = request.nextUrl.searchParams.get('next');
  const next = nextPath === '/restablecer' ? '/restablecer' : '/profile';
  if (!code) return NextResponse.redirect(new URL('/login?error=confirmation', request.url));
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return NextResponse.redirect(new URL('/login?error=confirmation', request.url));
  return NextResponse.redirect(new URL(next, request.url));
}
