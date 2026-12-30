# Modelo de base de datos

Migraciones SQL en `supabase/migrations/001..010`. UUID identifica registros; precios e importes son enteros COP. `order_items` conserva nombre, SKU, precio unitario y cantidad al momento de comprar; `orders.shipping_address` guarda la dirección histórica como JSON. La migración 010 corrige la validación de moneda al aprobar pagos simulados: consulta `orders.currency`, porque `payments` no tiene una columna `currency`.

## Entidades y relaciones

```mermaid
erDiagram
 AUTH_USERS ||--|| PROFILES : identity
 PROFILES ||--o{ ADDRESSES : owns
 CATEGORIES ||--o{ PRODUCTS : groups
 PRODUCTS ||--o{ PRODUCT_IMAGES : has
 PRODUCTS ||--|| INVENTORY : tracks
 PRODUCTS ||--o{ INVENTORY_MOVEMENTS : audits
 PROFILES ||--o{ CARTS : owns
 CARTS ||--o{ CART_ITEMS : contains
 PRODUCTS ||--o{ CART_ITEMS : selected
 PROFILES ||--o{ ORDERS : places
 CARTS o|--o| ORDERS : checkout_source
 ORDERS ||--|{ ORDER_ITEMS : snapshots
 ORDERS ||--o| PAYMENTS : payment
 PAYMENTS ||--o{ PAYMENT_EVENTS : logs
 ORDERS ||--o{ ORDER_STATUS_HISTORY : tracks
 PROFILES ||--o{ ADMIN_AUDIT_LOGS : performs
```

| Tabla | Función y campos relevantes |
|---|---|
| `profiles` | Referencia a Auth, nombre, teléfono, rol (`customer/admin`), términos y `is_active`. |
| `addresses` | Entrega del usuario; dirección predeterminada única. |
| `categories` | Nombre, slug, descripción y activación. |
| `products` | SKU/slug únicos, categoría, precio COP, publicación, destacado y estado derivado. |
| `product_images` | Ruta segura de Storage, texto alt, orden y principal única. |
| `inventory` | Un registro por producto, saldo no negativo y umbral bajo. |
| `inventory_movements` | Ledger: delta, tipo, cantidad, saldos anterior/posterior, responsable, motivo, pedido y fecha. |
| `carts`, `cart_items` | Un carrito activo por usuario; cantidades limitadas. |
| `orders`, `order_items` | Pedido, estados logísticos/pago, COP y líneas congeladas. La cancelación/devolución queda relacionada. |
| `payments` | Un pago por pedido, UUID de transacción, importe, método y expiración. Proveedor restringido a `simulation`. |
| `payment_events` | Eventos idempotentes de la transacción, estado previo/nuevo, actor y metadata. |
| `order_status_history` | Trazabilidad de transiciones logísticas. |
| `admin_audit_logs` | Actor, ruta/acción, recurso, método, resultado y fecha. |

## Estados

- Pedido: `pending_payment → confirmed → preparing → shipped → delivered`; cancelación permitida por reglas de transición.
- Pago: `pending`, `processing`, `approved`, `rejected`, `cancelled`, `expired` (puede quedar `pending` en el sandbox).
- El inventario no se reserva durante checkout. Solo pago aprobado, validado por RPC SQL, descuenta stock. Rechazo/cancelación/expiración dejan stock intacto. Cancelar un pedido ya pagado restaura stock con ledger.

## RLS y autoridad

RLS está habilitado en las tablas principales y tablas de auditoría/eventos. Políticas de lectura exponen categorías/productos/inventario publicados y filas privadas ligadas a `auth.uid()`. Se revoca DML a `anon` y `authenticated`; el backend usa `service_role`, que **evade RLS**, por lo que Express debe verificar siempre usuario, propietario y rol. Los RPC de inventario, checkout, pago y gestión restringida de roles revocan `EXECUTE` público y se conceden a `service_role`. No se probó la aplicación de estas políticas en una instancia Supabase en esta sesión.

## Funciones transaccionales principales

`checkout_order`, `add_cart_item`, `update_cart_item`, `apply_inventory_movement`, `receive_inventory`, `issue_inventory`, `adjust_inventory`, `set_order_status`, `return_order_item`, `inventory_reconciliation`, `start_simulated_payment`, `resolve_simulated_payment`, `cancel_simulated_payment`, `expire_simulated_payments`, `admin_set_user_role`, `admin_set_user_active`, `admin_dashboard_metrics` y `admin_report_data`.
