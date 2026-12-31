import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '../../../../lib/supabase-server';
import { isSameOriginRequest } from '../../../../lib/request-origin';

const allowedMethods = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);
async function forward(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  if (!allowedMethods.has(request.method)) return NextResponse.json({ error: 'Metodo no permitido.' }, { status: 405 });
  if (request.method !== 'GET' && request.method !== 'HEAD' && !isSameOriginRequest(request)) {
    return NextResponse.json({ error: 'Origen de solicitud no permitido.' }, { status: 403 });
  }
  const { path } = await context.params;
  if (!path.length || path.some(part => part === '..' || part.includes('/'))) return NextResponse.json({ error: 'Ruta invalida.' }, { status: 400 });
  try {
    if (!(process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL) || !(process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)) {
      return NextResponse.json({ error: 'Configura las variables de Supabase para usar la API.' }, { status: 503 });
    }
    const supabase = await createSupabaseServerClient();
    const { data: { session } } = await supabase.auth.getSession();
    const target = new URL(`/api/v1/${path.map(encodeURIComponent).join('/')}${request.nextUrl.search}`, process.env.API_URL ?? 'http://localhost:4000');
    const headers = new Headers();
    const contentType = request.headers.get('content-type');
    if (contentType) headers.set('Content-Type', contentType);
    if (session?.access_token) headers.set('Authorization', `Bearer ${session.access_token}`);
    const init: RequestInit = { method: request.method, headers, cache: 'no-store' };
    if (request.method !== 'GET' && request.method !== 'HEAD') init.body = await request.arrayBuffer();
    const upstream = await fetch(target, init);
    const responseHeaders = new Headers({ 'Cache-Control': 'no-store' });
    const upstreamType = upstream.headers.get('content-type');
    if (upstreamType) responseHeaders.set('Content-Type', upstreamType);
    return new NextResponse(upstream.status === 204 ? null : await upstream.arrayBuffer(), { status: upstream.status, headers: responseHeaders });
  } catch { return NextResponse.json({ error: 'No fue posible conectar con el servicio. Verifica Supabase, API_URL y la API.' }, { status: 502 }); }
}
export { forward as GET, forward as POST, forward as PUT, forward as PATCH, forward as DELETE };
