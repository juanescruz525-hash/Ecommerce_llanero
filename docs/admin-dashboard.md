# Panel administrativo

El panel independiente de clientes está disponible en `/admin`. Su API exige sesión Supabase válida y rol `admin` en cada ruta. El frontend verifica rol para navegación, pero el backend vuelve a validar la autorización. `profiles.is_active=false` impide que la API acepte nuevas solicitudes de esa cuenta.

## Módulos

- **Resumen:** ventas pagadas acumuladas, pedidos totales, pagos pendientes, pedidos entregados, productos, agotados, inventario bajo, clientes e ingresos para el período elegido. Las cifras se calculan con `admin_dashboard_metrics` desde pedidos, perfiles e inventario persistidos.
- **Productos y categorías:** alta, edición, publicación, precios, referencias, categorías e imágenes con Supabase Storage. La eliminación comercial de productos/categorías se realiza desactivando su publicación/estado para conservar referencias históricas.
- **Inventario:** saldo, umbral, entradas, salidas, ajustes, ledger, filtros por fecha y conciliación. Las mutaciones usan RPC transaccionales de PostgreSQL.
- **Pedidos:** lista, estado de pago, dirección de entrega, líneas e historial. Las transiciones se validan en `set_order_status`; cancelaciones restauran unidades. Los pedidos pendientes de pago cancelan su transacción simulada.
- **Usuarios:** datos de contacto, historial comercial, activación y rol. Los cambios de rol pasan por `admin_set_user_role`, que conserva al menos un administrador activo. Una cuenta inactiva queda bloqueada en middleware.
- **Reportes:** ventas agrupadas por fecha, productos más vendidos y pedidos por estado. Solo incluye importes con estado de pago aprobado.
- **Pagos:** lista de transacciones ficticias y auditoría de eventos.

## Auditoría

El middleware registra solicitudes administrativas que modifican datos en `admin_audit_logs` con actor, acción, ruta, método, resultado y hora. Los cambios de rol también dejan auditoría dentro de la transacción PostgreSQL. El registro está habilitado con RLS y no es modificable por clientes.

## Configuración y comprobación

Aplica las migraciones 001 a 009 en orden. Ejecuta `npm run build` para compilar API y frontend. Las consultas reales de PostgreSQL requieren configurar Supabase; las migraciones y reportes deben probarse en una instancia Supabase de desarrollo antes de operar con datos.

