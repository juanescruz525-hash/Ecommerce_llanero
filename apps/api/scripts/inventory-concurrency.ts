import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const productId = process.env.INVENTORY_TEST_PRODUCT_ID;
const actorId = process.env.INVENTORY_TEST_ACTOR_ID;
if (!url || !serviceKey || !productId || !actorId) {
  throw new Error('Configura SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, INVENTORY_TEST_PRODUCT_ID e INVENTORY_TEST_ACTOR_ID para probar concurrencia. Usa un producto dedicado.');
}
const db = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
const readStock = async () => {
  const { data, error } = await db.from('inventory').select('quantity_available').eq('product_id', productId).single();
  if (error) throw error;
  return data.quantity_available;
};
const rpc = (name: string, args: Record<string, unknown>) => db.rpc(name, args);
const baseline = await readStock();
let testFailed = false;
try {
  const replenished = await rpc('receive_inventory', { p_product_id: productId, p_quantity: 12, p_reason: 'Prueba automatizada de concurrencia', p_actor_id: actorId });
  if (replenished.error) throw replenished.error;
  const results = await Promise.all(Array.from({ length: 30 }, () => rpc('issue_inventory', {
    p_product_id: productId, p_quantity: 1, p_reason: 'Prueba automatizada de concurrencia', p_actor_id: actorId,
  })));
  const succeeded = results.filter(result => !result.error).length;
  if (succeeded !== 12) throw new Error(`Se esperaban exactamente 12 salidas aprobadas; se aprobaron ${succeeded}.`);
  const after = await readStock();
  if (after !== baseline) throw new Error(`Saldo incorrecto tras concurrencia: esperado ${baseline}, recibido ${after}.`);
  const { data: mismatches, error } = await rpc('inventory_reconciliation', {});
  if (error) throw error;
  if (mismatches?.some((row: { product_id: string }) => row.product_id === productId)) throw new Error('El saldo no coincide con la suma de movimientos del ledger.');
  console.log('OK: 30 salidas concurrentes sobre 12 unidades aprobaron exactamente 12; saldo restaurado y ledger conciliado.');
} catch (error) {
  testFailed = true;
  throw error;
} finally {
  const current = await readStock();
  const difference = current - baseline;
  if (difference > 0) {
    const result = await rpc('issue_inventory', { p_product_id: productId, p_quantity: difference, p_reason: 'Restauración de prueba automatizada', p_actor_id: actorId });
    if (result.error) throw result.error;
  } else if (difference < 0) {
    const result = await rpc('receive_inventory', { p_product_id: productId, p_quantity: -difference, p_reason: 'Restauración de prueba automatizada', p_actor_id: actorId });
    if (result.error) throw result.error;
  }
  if (!testFailed && await readStock() !== baseline) throw new Error('No se logró restaurar el saldo inicial de la prueba.');
}
