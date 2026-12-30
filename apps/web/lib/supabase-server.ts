import { createServerClient, type SetAllCookies } from '@supabase/ssr';
import { cookies } from 'next/headers';

export async function createSupabaseServerClient() {
  const store = await cookies();
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error('Supabase no está configurado en el servidor.');
  return createServerClient(url, key, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: ((values) => {
        for (const { name, value, options } of values) store.set(name, value, {
          ...options, httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/',
        });
      }) as SetAllCookies,
    },
  });
}
