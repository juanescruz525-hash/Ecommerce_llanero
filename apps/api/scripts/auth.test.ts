import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import express from 'express';
import { createRequireAuth, requireAdmin } from '../src/middlewares/rbac.js';
import { errorHandler } from '../src/middlewares/errors.js';

const app = express();
const users = new Map<string, { id: string; role: 'customer' | 'admin'; active: boolean }>([['client-token', { id: 'client-1', role: 'customer', active:true }], ['admin-token', { id: 'admin-1', role: 'admin', active:true }], ['disabled-token', { id: 'disabled-1', role: 'customer', active:false }]]);
const requireAuth = createRequireAuth({
  validateToken: async token => users.get(token) ? { id: users.get(token)!.id } : null,
  getRole: async id => { const user=[...users.values()].find(item=>item.id===id); return user?.active?user.role:null; },
});
app.get('/private/orders/:orderId', requireAuth, (req, res) => {
  const orderOwner = 'client-1';
  if (req.user?.id !== orderOwner) return res.status(404).json({ error: 'Pedido no encontrado' });
  res.json({ orderId: req.params.orderId });
});
app.get('/admin', requireAuth, requireAdmin, (_req, res) => res.json({ ok: true }));
app.use(errorHandler);
let server: ReturnType<typeof app.listen>;
let origin: string;
before(async () => {
  server = app.listen(0);
  await new Promise<void>(resolve => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Test server did not bind a port');
  origin = `http://127.0.0.1:${address.port}`;
});
after(async () => { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); });

test('rechaza solicitudes sin sesiÃ³n y tokens invÃ¡lidos', async () => {
  assert.equal((await fetch(`${origin}/admin`)).status, 401);
  assert.equal((await fetch(`${origin}/admin`, { headers: { Authorization: 'Bearer fake-token' } })).status, 401);
});
test('rechaza cuentas desactivadas aunque presenten un token reconocido', async () => {
  const response=await fetch(`${origin}/admin`,{headers:{Authorization:'Bearer disabled-token'}});
  assert.equal(response.status,403);
  assert.equal((await response.json()).error,'Perfil de usuario no disponible');
});
test('permite al administrador y rechaza al cliente en ruta administrativa', async () => {
  assert.equal((await fetch(`${origin}/admin`, { headers: { Authorization: 'Bearer client-token' } })).status, 403);
  assert.equal((await fetch(`${origin}/admin`, { headers: { Authorization: 'Bearer admin-token' } })).status, 200);
});
test('un cliente solo obtiene su pedido y otro usuario recibe 404', async () => {
  assert.equal((await fetch(`${origin}/private/orders/order-1`, { headers: { Authorization: 'Bearer client-token' } })).status, 200);
  assert.equal((await fetch(`${origin}/private/orders/order-1`, { headers: { Authorization: 'Bearer admin-token' } })).status, 404);
});


