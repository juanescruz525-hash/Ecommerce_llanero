import type { NextRequest } from 'next/server';

/** Require an exact browser origin match, allowing the public URL configured behind a proxy. */
export function isSameOriginRequest(request: NextRequest): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return false;

  const expectedOrigins = [request.nextUrl.origin, process.env.APP_ORIGIN]
    .filter((value): value is string => Boolean(value))
    .flatMap(value => {
      try { return [new URL(value).origin]; }
      catch { return []; }
    });

  try { return expectedOrigins.includes(new URL(origin).origin) && expectedOrigins.includes(origin); }
  catch { return false; }
}
