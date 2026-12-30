import { Router } from 'express';
import { z } from 'zod';
import sharp from 'sharp';
import { adminDb } from '../config/supabase.js';
import { requireAdmin, requireAuth } from '../middlewares/auth.js';
import { HttpError } from '../middlewares/errors.js';
import { imageUpload } from '../middlewares/imageUpload.js';
import { catalogRoutes } from './catalog.routes.js';
import { createCheckout } from '../controllers/checkout.controller.js';
import { adminPaymentEvents, adminPayments, cancelPayment, expirePayments, getPayment, getPaymentConfig, resolvePayment, startPayment } from '../controllers/payments.controller.js';
import { addressInputSchema, categoryInputSchema, productInputSchema, uuidSchema } from '../validators/schemas.js';

export const api = Router();
api.use(catalogRoutes);

// Audit every authenticated administrative mutation after its response is sent.
api.use('/admin', requireAuth, requireAdmin, (req, res, next) => {
  res.once('finish', () => {
    if (req.method === 'GET' || !req.user) return;
    void (async () => {
      try {
        const segments = req.path.split('/').filter(Boolean);
        const resourceId = req.params.productId ?? req.params.orderId ?? req.params.userId ?? req.params.categoryId
          ?? segments.find(segment => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(segment)) ?? null;
        const { error } = await adminDb.from('admin_audit_logs').insert({
          actor_id: req.user!.id, action: `${req.method.toLowerCase()} ${req.path}`,
          resource: segments[0] || 'admin', resource_id: resourceId,
          http_method: req.method, outcome: res.statusCode,
        });
        if (error) console.error('Admin audit insert failed', { code: error.code });
      } catch { console.error('Admin audit insert failed'); }
    })();
  });
  next();
});

api.get('/health', (_req, res) => res.json({ status: 'ok' }));

api.get('/me', requireAuth, async (req, res, next) => { const { data, error } = await adminDb.from('profiles').select('id,full_name,phone,role').eq('id', req.user!.id).single(); if (error) return next(error); res.json({ data }); });
api.patch('/me', requireAuth, async (req, res, next) => {
  const input = z.object({ full_name: z.string().trim().min(2).max(120).optional(), phone: z.string().trim().max(30).nullable().optional() }).safeParse(req.body);
  if (!input.success) return next(new HttpError(400, input.error.issues[0].message));
  const { data, error } = await adminDb.from('profiles').update(input.data).eq('id', req.user!.id).select('id,full_name,phone,role').single(); if (error) return next(error); res.json({ data });
});
api.get('/me/addresses', requireAuth, async (req, res, next) => { const { data, error } = await adminDb.from('addresses').select('*').eq('user_id', req.user!.id).order('created_at'); if (error) return next(error); res.json({ data }); });
api.post('/me/addresses', requireAuth, async (req, res, next) => { const parsed = addressInputSchema.safeParse(req.body); if (!parsed.success) return next(new HttpError(400, parsed.error.issues[0].message)); const { data, error } = await adminDb.from('addresses').insert({ ...parsed.data, user_id: req.user!.id }).select().single(); if (error) return next(error); res.status(201).json({ data }); });
api.patch('/me/addresses/:addressId', requireAuth, async (req, res, next) => { const parsed = addressInputSchema.partial().safeParse(req.body); if (!parsed.success) return next(new HttpError(400, parsed.error.issues[0].message)); const { data, error } = await adminDb.from('addresses').update(parsed.data).eq('id', req.params.addressId).eq('user_id', req.user!.id).select().maybeSingle(); if (error) return next(error); if (!data) return next(new HttpError(404, 'Dirección no encontrada')); res.json({ data }); });
api.delete('/me/addresses/:addressId', requireAuth, async (req, res, next) => { const { error, count } = await adminDb.from('addresses').delete({ count: 'exact' }).eq('id', req.params.addressId).eq('user_id', req.user!.id); if (error) return next(error); if (!count) return next(new HttpError(404, 'Dirección no encontrada')); res.status(204).end(); });

api.get('/cart', requireAuth, async (req, res, next) => {
  const { data: cart, error: cartError } = await adminDb.from('carts').select('id').eq('user_id', req.user!.id).eq('status', 'active').maybeSingle();
  if (cartError) return next(cartError); if (!cart) return res.json({ data: { items: [], subtotal_cop: 0, shipping_cop: 0, total_cop: 0, currency: 'COP' } });
  const { data, error } = await adminDb.from('cart_items').select('id,product_id,quantity,products(id,name,slug,price_cop,status,product_images(storage_path,is_primary),inventory(quantity_available))').eq('cart_id', cart.id);
  if (error) return next(error);
  const items = data ?? [];
  const subtotal_cop = items.reduce((sum, item: any) => sum + item.quantity * item.products.price_cop, 0);
  const shipping_cop = 0;
  res.json({ data: { id: cart.id, items, subtotal_cop, shipping_cop, total_cop: subtotal_cop + shipping_cop, currency: 'COP' } });
});
api.post('/cart/items', requireAuth, async (req, res, next) => {
  const parsed = z.object({ product_id: uuidSchema, quantity: z.number().int().min(1).max(99) }).safeParse(req.body); if (!parsed.success) return next(new HttpError(400, parsed.error.issues[0].message));
  const { data, error } = await adminDb.rpc('add_cart_item', { p_user_id: req.user!.id, p_product_id: parsed.data.product_id, p_quantity: parsed.data.quantity });
  if (error) return next(new HttpError(error.code === 'P0001' ? 409 : 400, error.message)); res.status(201).json({ data });
});
api.patch('/cart/items/:itemId', requireAuth, async (req, res, next) => { const parsed = z.object({ quantity: z.number().int().min(1).max(99) }).safeParse(req.body); if (!parsed.success) return next(new HttpError(400, parsed.error.issues[0].message)); const { data, error } = await adminDb.rpc('update_cart_item', { p_user_id: req.user!.id, p_item_id: req.params.itemId, p_quantity: parsed.data.quantity }); if (error) return next(new HttpError(400, error.message)); res.json({ data }); });
api.delete('/cart/items/:itemId', requireAuth, async (req, res, next) => { const { data, error } = await adminDb.rpc('remove_cart_item', { p_user_id: req.user!.id, p_item_id: req.params.itemId }); if (error) return next(error); if (!data) return next(new HttpError(404, 'Artículo de carrito no encontrado')); res.status(204).end(); });
api.post('/checkout', requireAuth, createCheckout);
api.get('/payments/config', requireAuth, getPaymentConfig);
api.get('/payments/:transactionId', requireAuth, getPayment);
api.post('/payments/:transactionId/process', requireAuth, startPayment);
api.post('/payments/:transactionId/resolve', requireAuth, resolvePayment);
api.post('/payments/:transactionId/cancel', requireAuth, cancelPayment);
api.get('/me/orders', requireAuth, async (req, res, next) => { const { data, error } = await adminDb.from('orders').select('id,status,payment_status,total_cop,currency,shipping_address,created_at,order_items(id,product_name,quantity,returned_quantity,unit_price_cop)').eq('user_id', req.user!.id).order('created_at', { ascending: false }); if (error) return next(error); res.json({ data }); });
api.get('/me/orders/:orderId', requireAuth, async (req, res, next) => { const { data, error } = await adminDb.from('orders').select('*,order_items(*),order_status_history(*)').eq('id', req.params.orderId).eq('user_id', req.user!.id).maybeSingle(); if (error) return next(error); if (!data) return next(new HttpError(404, 'Pedido no encontrado')); res.json({ data }); });

api.get('/admin/products', requireAuth, requireAdmin, async (_req, res, next) => { const { data, error } = await adminDb.from('products').select('*,inventory(quantity_available),product_images(*)').order('created_at', { ascending: false }); if (error) return next(error); res.json({ data }); });
api.post('/admin/products', requireAuth, requireAdmin, async (req, res, next) => { const parsed = productInputSchema.safeParse(req.body); if (!parsed.success) return next(new HttpError(400, parsed.error.issues[0].message)); const { stock, ...product } = parsed.data; const { data, error } = await adminDb.rpc('admin_create_product', { p_product: product, p_stock: stock, p_actor_id: req.user!.id }); if (error) return next(new HttpError(400, error.message)); res.status(201).json({ data }); });
api.patch('/admin/products/:productId', requireAuth, requireAdmin, async (req, res, next) => { const parsed = productInputSchema.partial().omit({ stock: true }).safeParse(req.body); if (!parsed.success) return next(new HttpError(400, parsed.error.issues[0].message)); const { data, error } = await adminDb.from('products').update(parsed.data).eq('id', req.params.productId).select().maybeSingle(); if (error) return next(error); if (!data) return next(new HttpError(404, 'Producto no encontrado')); res.json({ data }); });
api.delete('/admin/products/:productId', requireAuth, requireAdmin, async (req, res, next) => { const { data, error } = await adminDb.from('products').update({ is_published: false }).eq('id', req.params.productId).select('id').maybeSingle(); if (error) return next(error); if (!data) return next(new HttpError(404, 'Producto no encontrado')); res.status(204).end(); });
async function normalizedImage(file: Express.Multer.File): Promise<Buffer> {
  try {
    const options = { limitInputPixels: 40_000_000, failOn: 'error' as const };
    const metadata = await sharp(file.buffer, options).metadata();
    if (!metadata.format || !['jpeg','png','webp'].includes(metadata.format) || (metadata.pages ?? 1) > 1 || !metadata.width || !metadata.height) throw new HttpError(415, 'Archivo no reconocido como imagen JPEG, PNG o WebP estática');
    const output = await sharp(file.buffer, options).rotate().resize({ width: 2400, height: 3000, fit: 'inside', withoutEnlargement: true }).webp({ quality: 84, effort: 4 }).toBuffer();
    if (output.length > 5 * 1024 * 1024) throw new HttpError(413, 'La imagen optimizada supera el límite de 5 MB');
    return output;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(415, 'La imagen está dañada o no se puede procesar');
  }
}
async function storeProductImage(productId: string, buffer: Buffer) {
  const path = `${productId}/${crypto.randomUUID()}.webp`;
  const { error } = await adminDb.storage.from('product-images').upload(path, buffer, { contentType: 'image/webp', cacheControl: '3600', upsert: false });
  if (error) throw error;
  return path;
}
api.post('/admin/products/:productId/images', requireAuth, requireAdmin, imageUpload.single('image'), async (req, res, next) => {
  const productId = Array.isArray(req.params.productId) ? req.params.productId[0] : req.params.productId;
  const parsed = z.object({ alt_text: z.string().trim().max(180).default(''), is_primary: z.enum(['true','false']).default('false') }).safeParse({ alt_text: req.body.alt_text ?? '', is_primary: req.body.is_primary ?? 'false' });
  if (!parsed.success) return next(new HttpError(400, parsed.error.issues[0].message));
  if (!req.file) return next(new HttpError(400, 'Selecciona una imagen'));
  const product = await adminDb.from('products').select('id').eq('id', req.params.productId).maybeSingle();
  if (product.error) return next(product.error); if (!product.data) return next(new HttpError(404, 'Producto no encontrado'));
  const buffer = await normalizedImage(req.file); const path = await storeProductImage(productId, buffer);
  const { data: existingPrimary, error: primaryError } = await adminDb.from('product_images').select('id').eq('product_id', req.params.productId).eq('is_primary', true).maybeSingle();
  if (primaryError) { await adminDb.storage.from('product-images').remove([path]); return next(primaryError); }
  const isPrimary = parsed.data.is_primary === 'true' || !existingPrimary;
  const { data, error } = await adminDb.from('product_images').insert({ product_id: req.params.productId, storage_path: path, alt_text: parsed.data.alt_text, is_primary: isPrimary }).select().single();
  if (error) { await adminDb.storage.from('product-images').remove([path]); return next(error); }
  res.status(201).json({ data });
});
api.put('/admin/products/:productId/images/:imageId', requireAuth, requireAdmin, imageUpload.single('image'), async (req, res, next) => {
  const productId = Array.isArray(req.params.productId) ? req.params.productId[0] : req.params.productId;
  if (!req.file) return next(new HttpError(400, 'Selecciona una imagen para reemplazar'));
  const { data: current, error: currentError } = await adminDb.from('product_images').select('id,storage_path,alt_text,is_primary').eq('id', req.params.imageId).eq('product_id', req.params.productId).maybeSingle();
  if (currentError) return next(currentError); if (!current) return next(new HttpError(404, 'Imagen no encontrada'));
  const alt = z.string().trim().max(180).optional().safeParse(req.body.alt_text);
  if (!alt.success) return next(new HttpError(400, alt.error.issues[0].message));
  const buffer = await normalizedImage(req.file); const path = await storeProductImage(productId, buffer);
  const { data, error } = await adminDb.from('product_images').update({ storage_path: path, alt_text: alt.data ?? current.alt_text }).eq('id', current.id).select().single();
  if (error) { await adminDb.storage.from('product-images').remove([path]); return next(error); }
  const removed = await adminDb.storage.from('product-images').remove([current.storage_path]);
  if (removed.error) console.error('Replaced image cleanup failed', { productId: req.params.productId, imageId: current.id });
  res.json({ data });
});
api.patch('/admin/products/:productId/images/:imageId/primary', requireAuth, requireAdmin, async (req, res, next) => {
  const { data, error } = await adminDb.from('product_images').update({ is_primary: true }).eq('id', req.params.imageId).eq('product_id', req.params.productId).select().maybeSingle();
  if (error) return next(error); if (!data) return next(new HttpError(404, 'Imagen no encontrada')); res.json({ data });
});
api.delete('/admin/products/:productId/images/:imageId', requireAuth, requireAdmin, async (req, res, next) => {
  const { data, error } = await adminDb.from('product_images').select('storage_path').eq('id', req.params.imageId).eq('product_id', req.params.productId).maybeSingle();
  if (error) return next(error); if (!data) return next(new HttpError(404, 'Imagen no encontrada'));
  const deleted = await adminDb.from('product_images').delete().eq('id', req.params.imageId); if (deleted.error) return next(deleted.error);
  const removed = await adminDb.storage.from('product-images').remove([data.storage_path]); if (removed.error) return next(removed.error); res.status(204).end();
});
api.patch('/admin/products/:productId/inventory', requireAuth, requireAdmin, async (req, res, next) => { const parsed = z.object({ adjustment: z.number().int().min(-100000).max(100000).refine(value => value !== 0, 'El ajuste no puede ser cero'), reason: z.string().trim().min(3).max(240) }).safeParse(req.body); if (!parsed.success) return next(new HttpError(400, parsed.error.issues[0].message)); const { data, error } = await adminDb.rpc('adjust_inventory', { p_product_id: req.params.productId, p_adjustment: parsed.data.adjustment, p_reason: parsed.data.reason, p_actor_id: req.user!.id }); if (error) return next(new HttpError(400, error.message)); res.json({ data }); });
api.get('/admin/inventory', requireAuth, requireAdmin, async (req, res, next) => {
  const productId = typeof req.query.product_id === 'string' ? req.query.product_id : null;
  const lowOnly = req.query.low === 'true';
  let query = adminDb.from('products').select('id,name,sku,status,inventory(quantity_available,low_stock_threshold)').order('name');
  if (productId) query = query.eq('id', productId);
  const { data, error } = await query;
  if (error) return next(error);
  const rows = (data ?? []).map((product: any) => ({ ...product, inventory: (Array.isArray(product.inventory) ? product.inventory[0] : product.inventory) ?? { quantity_available: 0, low_stock_threshold: 5 } }));
  res.json({ data: lowOnly ? rows.filter(product => product.inventory.quantity_available <= product.inventory.low_stock_threshold) : rows });
});
api.get('/admin/inventory/movements', requireAuth, requireAdmin, async (req, res, next) => {
  const parsed = z.object({ product_id: uuidSchema.optional(), type: z.enum(['initial','entry','exit','sale','adjustment','return','cancellation']).optional(), from: z.string().datetime().optional(), to: z.string().datetime().optional(), limit: z.coerce.number().int().min(1).max(200).default(100), offset: z.coerce.number().int().min(0).default(0) }).safeParse(req.query);
  if (!parsed.success) return next(new HttpError(400, parsed.error.issues[0].message));
  const { product_id, type, from, to, limit, offset } = parsed.data;
  let query = adminDb.from('inventory_movements').select('id,product_id,movement_type,quantity,adjustment,stock_before,stock_after,reason,actor_id,order_id,created_at,products(name,sku),profiles(full_name)', { count: 'exact' }).order('created_at', { ascending: false }).range(offset, offset + limit - 1);
  if (product_id) query = query.eq('product_id', product_id);
  if (type) query = query.eq('movement_type', type);
  if (from) query = query.gte('created_at', from);
  if (to) query = query.lte('created_at', to);
  const { data, error, count } = await query;
  if (error) return next(error);
  res.json({ data, total: count ?? 0, limit, offset });
});
api.get('/admin/inventory/reconciliation', requireAuth, requireAdmin, async (_req, res, next) => {
  const { data, error } = await adminDb.rpc('inventory_reconciliation');
  if (error) return next(error);
  res.json({ data: data ?? [], consistent: !data?.length });
});
api.post('/admin/inventory/receipts', requireAuth, requireAdmin, async (req, res, next) => {
  const parsed = z.object({ product_id: uuidSchema, quantity: z.number().int().positive().max(100000), reason: z.string().trim().min(3).max(240) }).safeParse(req.body);
  if (!parsed.success) return next(new HttpError(400, parsed.error.issues[0].message));
  const { data, error } = await adminDb.rpc('receive_inventory', { p_product_id: parsed.data.product_id, p_quantity: parsed.data.quantity, p_reason: parsed.data.reason, p_actor_id: req.user!.id });
  if (error) return next(new HttpError(409, error.message));
  res.status(201).json({ data });
});
api.post('/admin/inventory/issues', requireAuth, requireAdmin, async (req, res, next) => {
  const parsed = z.object({ product_id: uuidSchema, quantity: z.number().int().positive().max(100000), reason: z.string().trim().min(3).max(240) }).safeParse(req.body);
  if (!parsed.success) return next(new HttpError(400, parsed.error.issues[0].message));
  const { data, error } = await adminDb.rpc('issue_inventory', { p_product_id: parsed.data.product_id, p_quantity: parsed.data.quantity, p_reason: parsed.data.reason, p_actor_id: req.user!.id });
  if (error) return next(new HttpError(409, error.message));
  res.status(201).json({ data });
});
api.patch('/admin/inventory/:productId/threshold', requireAuth, requireAdmin, async (req, res, next) => {
  const parsed = z.object({ threshold: z.number().int().min(0).max(100000) }).safeParse(req.body);
  if (!parsed.success) return next(new HttpError(400, parsed.error.issues[0].message));
  const { data, error } = await adminDb.rpc('set_low_stock_threshold', { p_product_id: req.params.productId, p_threshold: parsed.data.threshold });
  if (error) return next(new HttpError(404, error.message));
  res.json({ data });
});
api.post('/admin/orders/:orderId/returns', requireAuth, requireAdmin, async (req, res, next) => {
  const parsed = z.object({ order_item_id: uuidSchema, quantity: z.number().int().positive().max(99), reason: z.string().trim().min(3).max(240) }).safeParse(req.body);
  if (!parsed.success) return next(new HttpError(400, parsed.error.issues[0].message));
  const { data, error } = await adminDb.rpc('return_order_item', { p_order_id: req.params.orderId, p_order_item_id: parsed.data.order_item_id, p_quantity: parsed.data.quantity, p_reason: parsed.data.reason, p_actor_id: req.user!.id });
  if (error) return next(new HttpError(409, error.message));
  res.status(201).json({ data });
});
api.get('/admin/categories', requireAuth, requireAdmin, async (_req, res, next) => { const { data, error } = await adminDb.from('categories').select('*').order('name'); if (error) return next(error); res.json({ data }); });
api.post('/admin/categories', requireAuth, requireAdmin, async (req, res, next) => { const parsed = categoryInputSchema.safeParse(req.body); if (!parsed.success) return next(new HttpError(400, parsed.error.issues[0].message)); const { data, error } = await adminDb.from('categories').insert(parsed.data).select().single(); if (error) return next(error); res.status(201).json({ data }); });
api.patch('/admin/categories/:categoryId', requireAuth, requireAdmin, async (req, res, next) => { const parsed = categoryInputSchema.partial().safeParse(req.body); if (!parsed.success) return next(new HttpError(400, parsed.error.issues[0].message)); const { data, error } = await adminDb.from('categories').update(parsed.data).eq('id', req.params.categoryId).select().maybeSingle(); if (error) return next(error); if (!data) return next(new HttpError(404, 'Categoría no encontrada')); res.json({ data }); });
api.delete('/admin/categories/:categoryId', requireAuth, requireAdmin, async (req, res, next) => { const { data, error } = await adminDb.from('categories').update({ is_active: false }).eq('id', req.params.categoryId).select('id').maybeSingle(); if (error) return next(error); if (!data) return next(new HttpError(404, 'Categoría no encontrada')); res.status(204).end(); });
api.get('/admin/orders', requireAuth, requireAdmin, async (req, res, next) => { let query = adminDb.from('orders').select('id,user_id,status,payment_status,total_cop,created_at,profiles(full_name)', { count: 'exact' }).order('created_at', { ascending: false }); if (typeof req.query.status === 'string') query = query.eq('status', req.query.status); const { data, error, count } = await query; if (error) return next(error); res.json({ data, total: count ?? 0 }); });
api.get('/admin/orders/:orderId', requireAuth, requireAdmin, async (req, res, next) => { const { data, error } = await adminDb.from('orders').select('*,order_items(*),order_status_history(*)').eq('id', req.params.orderId).maybeSingle(); if (error) return next(error); if (!data) return next(new HttpError(404, 'Pedido no encontrado')); res.json({ data }); });
api.patch('/admin/orders/:orderId/status', requireAuth, requireAdmin, async (req, res, next) => {
  const parsed=z.object({status:z.enum(['preparing','shipped','delivered','cancelled'])}).safeParse(req.body);
  if(!parsed.success)return next(new HttpError(400,parsed.error.issues[0].message));
  if(parsed.data.status==='cancelled'){
    const order=await adminDb.from('orders').select('id,payment_status').eq('id',req.params.orderId).maybeSingle();
    if(order.error)return next(order.error);if(!order.data)return next(new HttpError(404,'Pedido no encontrado'));
    if(['pending','processing'].includes(order.data.payment_status)){
      const payment=await adminDb.from('payments').select('transaction_id').eq('order_id',req.params.orderId).maybeSingle();
      if(payment.error)return next(payment.error);if(!payment.data)return next(new HttpError(409,'No se encontró la transacción asociada'));
      const cancelled=await adminDb.rpc('cancel_simulated_payment',{p_transaction_id:payment.data.transaction_id,p_actor_id:req.user!.id,p_idempotency_key:crypto.randomUUID()});
      if(cancelled.error)return next(new HttpError(409,cancelled.error.message));return res.json({data:cancelled.data});
    }
  }
  const {data,error}=await adminDb.rpc('set_order_status',{p_order_id:req.params.orderId,p_status:parsed.data.status,p_actor_id:req.user!.id});
  if(error)return next(new HttpError(400,error.message));res.json({data});
});
api.get('/admin/users', requireAuth, requireAdmin, async (_req, res, next) => { const { data, error } = await adminDb.from('profiles').select('id,full_name,phone,role,is_active,created_at').order('created_at', { ascending: false }); if (error) return next(error); res.json({ data }); });
api.get('/admin/users/:userId/orders', requireAuth, requireAdmin, async (req, res, next) => { const { data, error } = await adminDb.from('orders').select('id,status,payment_status,total_cop,created_at').eq('user_id',req.params.userId).order('created_at',{ascending:false}); if (error) return next(error); res.json({ data }); });
api.patch('/admin/users/:userId/role', requireAuth, requireAdmin, async (req, res, next) => {
  const parsed = z.object({ role: z.enum(['customer', 'admin']) }).safeParse(req.body);
  if (!parsed.success) return next(new HttpError(400, parsed.error.issues[0].message));
  if (req.params.userId === req.user!.id && parsed.data.role !== 'admin') return next(new HttpError(400, 'No puedes quitarte tu propio rol administrador'));
  const { data, error } = await adminDb.rpc('admin_set_user_role', { p_actor_id:req.user!.id,p_user_id:req.params.userId,p_role:parsed.data.role });
  if (error) return next(new HttpError(409, error.message)); res.json({ data });
});
api.patch('/admin/users/:userId/active', requireAuth, requireAdmin, async (req, res, next) => {
  const parsed = z.object({ is_active:z.boolean() }).safeParse(req.body);
  if (!parsed.success) return next(new HttpError(400,parsed.error.issues[0].message));
  const {data,error}=await adminDb.rpc('admin_set_user_active',{p_actor_id:req.user!.id,p_user_id:req.params.userId,p_is_active:parsed.data.is_active});
  if (error) return next(new HttpError(409,error.message)); res.json({data});
});
api.get('/admin/reports/sales', requireAuth, requireAdmin, async (req, res, next) => { const from = typeof req.query.from === 'string' ? req.query.from : null, to = typeof req.query.to === 'string' ? req.query.to : null; const { data, error } = await adminDb.rpc('sales_report', { p_from: from, p_to: to }); if (error) return next(error); res.json({ data, currency: 'COP' }); });
api.get('/admin/dashboard', requireAuth, requireAdmin, async (req, res, next) => {
  const range = z.object({ from: z.string().datetime().optional(), to: z.string().datetime().optional() }).superRefine((value,ctx)=>{if(value.from&&value.to&&value.from>=value.to)ctx.addIssue({code:'custom',message:'El inicio debe ser anterior al fin',path:['from']});}).safeParse(req.query);
  if (!range.success) return next(new HttpError(400, range.error.issues[0].message));
  const { data, error } = await adminDb.rpc('admin_dashboard_metrics', { p_from: range.data.from ?? null, p_to: range.data.to ?? null });
  if (error) return next(error); res.setHeader('Cache-Control', 'no-store'); res.json({ data, currency: 'COP' });
});
api.get('/admin/reports', requireAuth, requireAdmin, async (req, res, next) => {
  const range = z.object({ from: z.string().datetime().optional(), to: z.string().datetime().optional() }).superRefine((value,ctx)=>{if(value.from&&value.to&&value.from>=value.to)ctx.addIssue({code:'custom',message:'El inicio debe ser anterior al fin',path:['from']});}).safeParse(req.query);
  if (!range.success) return next(new HttpError(400, range.error.issues[0].message));
  const { data, error } = await adminDb.rpc('admin_report_data', { p_from: range.data.from ?? null, p_to: range.data.to ?? null });
  if (error) return next(error); res.json({ data });
});
api.get('/admin/audit', requireAuth, requireAdmin, async (req, res, next) => {
  const { data, error } = await adminDb.from('admin_audit_logs').select('id,actor_id,action,resource,resource_id,http_method,outcome,created_at,profiles(full_name)').order('created_at',{ascending:false}).limit(200);
  if (error) return next(error); res.json({ data });
});
api.get('/admin/payments', requireAuth, requireAdmin, adminPayments);
api.get('/admin/payments/:transactionId/events', requireAuth, requireAdmin, adminPaymentEvents);
api.post('/admin/payments/expire', requireAuth, requireAdmin, expirePayments);

