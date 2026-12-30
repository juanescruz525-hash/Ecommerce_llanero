# Carrito y checkout

El carrito persistente se asocia al usuario autenticado en `carts`/`cart_items`. El backend obtiene precio vigente de PostgreSQL y calcula subtotal/total. La tarifa de envío actual está configurada en COP 0. El cliente solicita IDs/cantidades; no envía un importe confiable.

Checkout captura dirección de entrega y un método simulado, y envía solo `address_id`, `payment_method` y `idempotency_key`. La función `checkout_order` vuelve a leer carrito, catálogo y stock, calcula COP, crea pedido `pending_payment` y pago `pending`, y cierra el carrito. El inventario no se reserva todavía.

El identificador idempotente evita pedidos duplicados para reintentos. En la pantalla de pago el servidor inicia y resuelve la transacción ficticia. Solo una aprobación con monto/proveedor/stock validados confirma pedido y descuenta inventario en la misma transacción. Rechazo/cancelación/expiración no descuentan. Admin puede cancelar pago pendiente desde pedidos.

El cliente consulta historial en `/my-orders`. API detallada en [api.md](api.md); pasarela en [payments-simulator.md](payments-simulator.md). No se verificó contra una base Supabase real en esta sesión.
