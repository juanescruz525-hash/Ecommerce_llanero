import type { RequestHandler } from 'express';
import { z } from 'zod';
import { adminDb } from '../config/supabase.js';
import { env } from '../config/env.js';
import { HttpError } from '../middlewares/errors.js';

const uuid = z.string().uuid();
const results = ['approved','rejected','cancelled','expired','pending'] as const;
const testMode = env.PAYMENT_SIMULATOR_TEST_MODE === 'true' && process.env.NODE_ENV !== 'production';
const simulationMethods = [
  { id: 'card_credit', label: 'Tarjeta de crédito' },
  { id: 'card_debit', label: 'Tarjeta débito' },
  { id: 'pse', label: 'PSE' },
  { id: 'bank_transfer', label: 'Transferencia bancaria' },
] as const;

export const getPaymentConfig: RequestHandler = (_req, res) => res.json({
  data: { methods: simulationMethods, test_scenarios_enabled: testMode, default_result: env.PAYMENT_SIMULATOR_DEFAULT_RESULT, expires_in_minutes: 15, simulated_only: true },
});

async function ownedPayment(transactionId: string, userId: string) {
  const payment = await adminDb.from('payments').select('id,transaction_id,order_id,status,method,provider,amount_cop,currency,reference,expires_at,created_at,updated_at').eq('transaction_id', transactionId).maybeSingle();
  if (payment.error) throw payment.error;
  if (!payment.data) throw new HttpError(404, 'Transacción no encontrada');
  const order = await adminDb.from('orders').select('id,user_id,status,total_cop,currency,created_at,shipping_address,order_items(id,product_name,sku,quantity,unit_price_cop)').eq('id', payment.data.order_id).eq('user_id', userId).maybeSingle();
  if (order.error) throw order.error;
  if (!order.data) throw new HttpError(404, 'Transacción no encontrada');
  return { payment: payment.data, order: order.data };
}

export const getPayment: RequestHandler = async (req, res, next) => {
  try {
    const transactionId = uuid.parse(req.params.transactionId);
    let { payment, order } = await ownedPayment(transactionId, req.user!.id);
    if (['pending','processing'].includes(payment.status) && payment.expires_at && new Date(payment.expires_at).getTime() <= Date.now()) {
      const { error } = await adminDb.rpc('resolve_simulated_payment', {
        p_transaction_id: transactionId, p_result: 'expired', p_actor_id: null, p_idempotency_key: crypto.randomUUID(), p_reason: 'Transacción expirada por tiempo',
      });
      if (error) throw error;
      ({ payment, order } = await ownedPayment(transactionId, req.user!.id));
    }
    const events = await adminDb.from('payment_events').select('event_type,previous_status,new_status,reason,created_at').eq('payment_id', payment.id).order('created_at');
    if (events.error) throw events.error;
    res.setHeader('Cache-Control', 'no-store');
    res.json({ data: { ...payment, order, events: events.data ?? [] } });
  } catch (error) { next(error); }
};

export const startPayment: RequestHandler = async (req, res, next) => {
  try {
    const transactionId = uuid.parse(req.params.transactionId);
    const parsed = z.object({ idempotency_key: uuid }).safeParse(req.body);
    if (!parsed.success) throw new HttpError(400, 'Clave de idempotencia inválida');
    await ownedPayment(transactionId, req.user!.id);
    const { data, error } = await adminDb.rpc('start_simulated_payment', { p_transaction_id: transactionId, p_actor_id: req.user!.id, p_idempotency_key: parsed.data.idempotency_key });
    if (error) throw new HttpError(409, error.message);
    res.json({ data });
  } catch (error) { next(error); }
};

export const resolvePayment: RequestHandler = async (req, res, next) => {
  try {
    const transactionId = uuid.parse(req.params.transactionId);
    const parsed = z.object({ idempotency_key: uuid, scenario: z.enum(results).optional() }).safeParse(req.body);
    if (!parsed.success) throw new HttpError(400, 'Solicitud de simulación inválida');
    await ownedPayment(transactionId, req.user!.id);
    if (parsed.data.scenario && !testMode) throw new HttpError(403, 'Los escenarios de prueba están deshabilitados');
    // The client may select a test scenario only in the explicitly enabled sandbox.
    // It never submits a payment result; the server selects and applies it here.
    const result = testMode ? (parsed.data.scenario ?? env.PAYMENT_SIMULATOR_DEFAULT_RESULT) : env.PAYMENT_SIMULATOR_DEFAULT_RESULT;
    const { data, error } = await adminDb.rpc('resolve_simulated_payment', {
      p_transaction_id: transactionId, p_result: result, p_actor_id: req.user!.id, p_idempotency_key: parsed.data.idempotency_key,
      p_reason: result === 'approved' ? 'Resultado aprobado por el simulador del servidor' : `Escenario de prueba del simulador: ${result}`,
    });
    if (error) throw new HttpError(409, error.message);
    res.json({ data });
  } catch (error) { next(error); }
};

export const cancelPayment: RequestHandler = async (req, res, next) => {
  try {
    const transactionId = uuid.parse(req.params.transactionId);
    const parsed = z.object({ idempotency_key: uuid }).safeParse(req.body);
    if (!parsed.success) throw new HttpError(400, 'Clave de idempotencia inválida');
    await ownedPayment(transactionId, req.user!.id);
    const { data, error } = await adminDb.rpc('cancel_simulated_payment', { p_transaction_id: transactionId, p_actor_id: req.user!.id, p_idempotency_key: parsed.data.idempotency_key });
    if (error) throw new HttpError(409, error.message);
    res.json({ data });
  } catch (error) { next(error); }
};

export const adminPayments: RequestHandler = async (req, res, next) => {
  try {
    const expiry = await adminDb.rpc('expire_simulated_payments', { p_limit: 100 });
    if (expiry.error) throw expiry.error;
    const parsed = z.object({ status: z.enum(['pending','processing','approved','rejected','cancelled','expired']).optional(), from: z.string().datetime().optional(), to: z.string().datetime().optional(), limit: z.coerce.number().int().min(1).max(200).default(100), offset: z.coerce.number().int().min(0).default(0) }).safeParse(req.query);
    if (!parsed.success) throw new HttpError(400, parsed.error.issues[0].message);
    let query = adminDb.from('payments').select('id,transaction_id,order_id,status,method,provider,amount_cop,currency,reference,expires_at,created_at,updated_at,orders!inner(user_id,status,total_cop,created_at,profiles(full_name))', { count: 'exact' }).order('created_at', { ascending: false }).range(parsed.data.offset, parsed.data.offset + parsed.data.limit - 1);
    if (parsed.data.status) query = query.eq('status', parsed.data.status);
    if (parsed.data.from) query = query.gte('created_at', parsed.data.from);
    if (parsed.data.to) query = query.lte('created_at', parsed.data.to);
    const { data, error, count } = await query;
    if (error) throw error;
    res.json({ data: data ?? [], total: count ?? 0, limit: parsed.data.limit, offset: parsed.data.offset });
  } catch (error) { next(error); }
};

export const adminPaymentEvents: RequestHandler = async (req, res, next) => {
  try {
    const transactionId = uuid.parse(req.params.transactionId);
    const payment = await adminDb.from('payments').select('id,transaction_id,status,method,amount_cop,currency,reference').eq('transaction_id', transactionId).maybeSingle();
    if (payment.error) throw payment.error;
    if (!payment.data) throw new HttpError(404, 'Transacción no encontrada');
    const events = await adminDb.from('payment_events').select('event_type,previous_status,new_status,actor_id,reason,metadata,created_at,profiles(full_name)').eq('payment_id', payment.data.id).order('created_at');
    if (events.error) throw events.error;
    res.json({ data: { payment: payment.data, events: events.data ?? [] } });
  } catch (error) { next(error); }
};

export const expirePayments: RequestHandler = async (_req, res, next) => {
  const { data, error } = await adminDb.rpc('expire_simulated_payments', { p_limit: 1000 });
  if (error) return next(error);
  res.json({ data: { expired: data ?? 0 } });
};
