import { adminDb } from '../config/supabase.js';

export function confirmCheckout(userId: string, addressId: string, idempotencyKey: string, paymentMethod: string) {
  return adminDb.rpc('checkout_order', { p_user_id: userId, p_address_id: addressId, p_idempotency_key: idempotencyKey, p_payment_method: paymentMethod });
}
