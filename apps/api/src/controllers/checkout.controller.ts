import type { RequestHandler } from 'express';
import { z } from 'zod';
import { checkout } from '../services/checkout.service.js';
import { HttpError } from '../middlewares/errors.js';

const input = z.object({ address_id: z.string().uuid(), idempotency_key: z.string().uuid(), payment_method: z.enum(['card_credit','card_debit','pse','bank_transfer']) });
export const createCheckout: RequestHandler = async (req, res, next) => {
  const parsed = input.safeParse(req.body);
  if (!parsed.success) return next(new HttpError(400, 'Dirección, método de pago o clave de confirmación inválidos'));
  const { data, error } = await checkout(req.user!.id, parsed.data.address_id, parsed.data.idempotency_key, parsed.data.payment_method);
  if (error) return next(new HttpError(error.code === 'P0001' ? 409 : 400, error.message));
  res.status(data?.duplicate ? 200 : 201).json({ data });
};
