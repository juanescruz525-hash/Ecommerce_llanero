import type { RequestHandler } from 'express';
import { HttpError } from './errors.js';

type AuthProvider = {
  validateToken: (token: string) => Promise<{ id: string } | null>;
  getRole: (userId: string) => Promise<'customer' | 'admin' | null>;
};
export function createRequireAuth(provider: AuthProvider): RequestHandler {
  return async (req, _res, next) => {
    try {
      const header = req.header('authorization');
      if (!header?.startsWith('Bearer ') || header.length <= 7) throw new HttpError(401, 'Inicia sesión para continuar');
      const auth = await provider.validateToken(header.slice(7));
      if (!auth) throw new HttpError(401, 'Sesión inválida o vencida');
      const role = await provider.getRole(auth.id);
      if (!role) throw new HttpError(403, 'Perfil de usuario no disponible');
      req.user = { id: auth.id, role };
      next();
    } catch (error) { next(error); }
  };
}
export const requireAdmin: RequestHandler = (req, _res, next) => {
  if (req.user?.role !== 'admin') return next(new HttpError(403, 'Se requiere rol administrador'));
  next();
};
