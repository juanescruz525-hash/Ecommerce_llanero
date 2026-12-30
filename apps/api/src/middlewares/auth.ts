import { adminDb } from '../config/supabase.js';
import { createRequireAuth, requireAdmin } from './rbac.js';
export { requireAdmin };

export const requireAuth = createRequireAuth({
  validateToken: async token => {
    const { data, error } = await adminDb.auth.getUser(token);
    return error || !data.user ? null : { id: data.user.id };
  },
  getRole: async id => {
    const { data, error } = await adminDb.from('profiles').select('role,is_active').eq('id', id).single();
    return error || !data || data.is_active === false ? null : data.role;
  },
});
