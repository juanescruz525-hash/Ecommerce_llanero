import { confirmCheckout } from '../repositories/checkout.repository.js';

export async function checkout(userId: string, addressId: string, idempotencyKey: string, paymentMethod: string) {
  const { data, error } = await confirmCheckout(userId, addressId, idempotencyKey, paymentMethod);
  return { data, error };
}
