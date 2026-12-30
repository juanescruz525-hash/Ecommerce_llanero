import { adminDb } from '../src/config/supabase.js';

const userId = process.argv[2];
if (!userId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId)) {
  console.error('Uso: npm run create:admin -- <user-uuid>');
  process.exit(2);
}
const { data: authUser, error: authError } = await adminDb.auth.admin.getUserById(userId);
if (authError || !authUser.user?.email_confirmed_at) {
  console.error('No existe una cuenta confirmada con ese identificador.');
  process.exit(1);
}
const { data: existingAdmins, error: listError } = await adminDb.from('profiles').select('id').eq('role', 'admin').limit(1);
if (listError) throw listError;
if (existingAdmins?.length) {
  console.error('Ya hay un administrador. Usa la gestión autenticada de usuarios para cambios posteriores.');
  process.exit(1);
}
const { data, error } = await adminDb.from('profiles').update({ role: 'admin' }).eq('id', userId).select('id,role').single();
if (error) throw error;
console.log(`Administrador inicial creado para ${authUser.user.email} (${data.id}).`);
