# API REST

Base local: `http://localhost:4000/api/v1`. La web usa su proxy same-origin `/api/backend/*`. Rutas privadas reciben bearer token agregado desde la sesión server-side Supabase. Las rutas `/admin/*` validan sesión y rol en Express. Las mutaciones de navegador contra proxies Next validan origen. Respuestas normales usan JSON `{ data: ... }` (o `{ message: ... }`); errores `{ error: "..." }`. Eliminaciones exitosas responden 204 sin body. Límites inválidos suelen ser 400, sesión faltante 401, rol insuficiente 403 y recurso de cliente ajeno 404.

## Público

| Método | Ruta | Uso / parámetros |
|---|---|---|
| GET | `/health` | Estado de API. |
| GET | `/categories` | Categorías activas. |
| GET | `/products` | Query opcional: `page`, `limit` (1–48), `search`, `category`, `minPrice`, `maxPrice`, `sort=newest\|price_asc\|price_desc`, `featured=true\|false`. |
| GET | `/products/:slug` | Detalle publicado con imágenes e inventario visible. |
| GET | `/products/:slug/related` | Productos relacionados. |

## Cliente autenticado

| Método | Ruta | Uso / body |
|---|---|---|
| GET | `/me` | Perfil propio y rol vigente. |
| PATCH | `/me` | `full_name`, `phone`. |
| GET/POST | `/me/addresses` | Listar o crear dirección propia. Campos: `recipient`, `line1`, `line2?`, `instructions?`, `city`, `department`, `postal_code?`, `phone`, `is_default?`. |
| PATCH/DELETE | `/me/addresses/:addressId` | Modificar/eliminar solo dirección del usuario. |
| GET | `/cart` | Carrito actual, precios/subtotal/total calculados con productos de DB; envío configurado COP 0. |
| POST | `/cart/items` | `{ product_id, quantity }`. |
| PATCH | `/cart/items/:itemId` | `{ quantity }`, de 1 a 99 y con validación de stock. |
| DELETE | `/cart/items/:itemId` | Retira artículo propio. |
| POST | `/checkout` | `{ address_id, payment_method, idempotency_key }`; crea pedido y transacción simulada pendientes. No acepta precio desde navegador. |
| GET | `/payments/config` | Métodos y configuración de escenarios simulados. |
| GET | `/payments/:transactionId` | Transacción propia, pedido y eventos. |
| POST | `/payments/:transactionId/process` | `{ idempotency_key }`; inicia procesamiento simulado. |
| POST | `/payments/:transactionId/resolve` | `{ idempotency_key, scenario? }`; `scenario` solo se acepta cuando el servidor habilita test mode. El backend decide y persiste resultado. |
| POST | `/payments/:transactionId/cancel` | `{ idempotency_key }`. |
| GET | `/me/orders` | Historial propio. |
| GET | `/me/orders/:orderId` | Detalle solo si pertenece al usuario. |

Métodos de pago admitidos: `card_credit`, `card_debit`, `pse`, `bank_transfer`. Escenarios: `approved`, `rejected`, `cancelled`, `expired`, `pending`. No se reciben datos bancarios, PAN ni CVV.

## Administrador

Todas las siguientes rutas exigen sesión y rol `admin`; `requireAuth`/`requireAdmin` verifican en backend.

| Método | Ruta | Uso |
|---|---|---|
| GET/POST | `/admin/products` | Listar o crear producto y saldo inicial. |
| PATCH/DELETE | `/admin/products/:productId` | Editar o despublicar. DELETE es baja lógica. |
| POST | `/admin/products/:productId/images` | Multipart `image`, `alt_text?`, `is_primary?`. |
| PUT | `/admin/products/:productId/images/:imageId` | Reemplazar foto vía multipart. |
| PATCH/DELETE | `/admin/products/:productId/images/:imageId/primary` o `/images/:imageId` | Elegir principal o eliminar foto. |
| PATCH | `/admin/products/:productId/inventory` | `{ adjustment, reason }`. |
| GET | `/admin/inventory` | `low=true` y/o `product_id`. |
| GET | `/admin/inventory/movements` | Filtros `product_id`, `type`, `from`, `to`, `limit`, `offset`. |
| GET | `/admin/inventory/reconciliation` | Diferencias entre saldo y ledger. |
| POST | `/admin/inventory/receipts`, `/admin/inventory/issues` | `{ product_id, quantity, reason }`. |
| PATCH | `/admin/inventory/:productId/threshold` | `{ threshold }`. |
| GET/POST | `/admin/categories` | Listar/crear. |
| PATCH/DELETE | `/admin/categories/:categoryId` | Editar/desactivar. DELETE es baja lógica. |
| GET | `/admin/orders` | Lista; acepta `status`. |
| GET | `/admin/orders/:orderId` | Pedido, entrega, ítems e historial. |
| PATCH | `/admin/orders/:orderId/status` | `{ status }`; transiciones según estado. Cancelar pedido pagado repone stock; cancelar pago pendiente resuelve la transacción simulada. |
| POST | `/admin/orders/:orderId/returns` | `{ order_item_id, quantity, reason }`; solo pedido entregado. |
| GET | `/admin/users` | Datos de contacto, estado y rol. |
| GET | `/admin/users/:userId/orders` | Historial comercial. |
| PATCH | `/admin/users/:userId/role` | `{ role: customer\|admin }`, función SQL restringida. |
| PATCH | `/admin/users/:userId/active` | `{ is_active }`, protege el último admin activo. |
| GET | `/admin/dashboard` | Query ISO `from`, `to`; métricas reales. |
| GET | `/admin/reports` | Query ISO `from`, `to`; ventas por día, productos, estados e inventario. |
| GET | `/admin/reports/sales` | Resumen de ventas pagadas. |
| GET | `/admin/audit` | Últimos registros administrativos. |
| GET | `/admin/payments` | Historial; acepta `status`, `from`, `to`, `limit`, `offset`. |
| GET | `/admin/payments/:transactionId/events` | Auditoría de eventos de transacción. |
| POST | `/admin/payments/expire` | Ejecuta limpieza de transacciones vencidas. |

## Operaciones de Auth web

Se exponen desde Next server routes, no desde Express: `GET /api/auth?action=session`; `POST /api/auth?action=register|login|recover|password|logout`; `GET /api/auth/callback`. Los POST validan origen. Consultar [auth-security.md](auth-security.md).
