# Inventario transaccional

## Reglas

- El saldo no puede ser negativo. Entradas, salidas y ajustes manuales validan cantidad/motivo.
- Checkout pendiente no reserva stock. Al aprobar pago, PostgreSQL bloquea inventario en orden estable, revalida disponibilidad y descuenta junto a la confirmación del pedido.
- Rechazo/cancelación/expiración no modifican saldo. Cancelar pedido confirmado/en preparación repone el saldo con movimiento de reversa. Devolución parcial solo en pedidos entregados y limitada a unidades compradas.
- Un movimiento registra tipo, cantidad, delta, antes/después, producto, motivo, hora, actor y pedido opcional.

## RPC y rutas

RPCs PostgreSQL: `apply_inventory_movement`, `receive_inventory`, `issue_inventory`, `adjust_inventory`, `set_low_stock_threshold`, `set_order_status`, `return_order_item`, `inventory_reconciliation`.

REST administrativa (todas requieren admin):

- `GET /api/v1/admin/inventory?low=true&product_id=...`
- `POST /api/v1/admin/inventory/receipts` y `/issues` con `{ product_id, quantity, reason }`
- `PATCH /api/v1/admin/products/:productId/inventory` con `{ adjustment, reason }`
- `PATCH /api/v1/admin/inventory/:productId/threshold` con `{ threshold }`
- `GET /api/v1/admin/inventory/movements` con filtros por producto/tipo/fechas
- `GET /api/v1/admin/inventory/reconciliation`
- `POST /api/v1/admin/orders/:orderId/returns`

## Verificación

pgTAP está en `supabase/tests/004_inventory_ledger.sql` y `007_simulated_payments.sql`. `npm run test:inventory:concurrency` requiere URL/service key e IDs de producto y actor dedicados. En la revisión actual no pudo correr por ausencia de entorno Supabase; no se reporta como aprobado. Informe: [qa-report.md](qa-report.md).
