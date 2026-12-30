# Revision de liberacion: seguridad y calidad

## Decision

**No aprobado para liberacion productiva.** El codigo compila y la suite local pasa, pero no se comprobo una conexion real con Supabase, migraciones, Auth, Storage, operaciones transaccionales ni experiencia E2E de navegador. No desplegar ni tratar esta revision como certificacion de seguridad.

## Evidencia ejecutada

- `npm test`: 11/11 aprobadas. Incluye middleware con proveedor controlado, validaciones Zod y acceso anonimo a rutas privadas.
- Prueba HTTP Express: 52/52 rutas privadas de cliente/admin devolvieron 401 JSON sin credenciales; `/health` respondio 200 JSON.
- `npm run build`: API TypeScript y Next.js compilaron.
- `npm run test:inventory:concurrency`: se intento; aborto antes del caso porque faltaban credenciales e IDs de Supabase. No se cuenta como aprobado.

Detalle por escenario: [qa-report.md](qa-report.md).

## Controles revisados en codigo

- La clave service role se lee solo en API/scripts servidor; el ejemplo web usa clave anon.
- Alta publica no admite rol; middleware consulta rol vigente y estado activo.
- `requireAuth`/`requireAdmin` protegen rutas. 52 rutas privadas pasaron el test HTTP sin sesion.
- Las politicas RLS de catalogo/datos propios estan declaradas y tablas principales habilitan RLS. Express usa service role, que evade RLS; los permisos del backend son obligatorios.
- Pago restringido al proveedor `simulation`, sin PAN, CVV ni credenciales.
- Checkout calcula importe en PostgreSQL; la aprobacion simulada validada es la que cambia inventario.
- Schemas Zod validan datos de producto, categoria, direccion y catalogo. Las imagenes se decodifican y normalizan en servidor.

Es una revision de configuracion/codigo, no una comprobacion de controles ejecutados contra Supabase.

## Pendientes antes de release

**Hallazgo nuevo:** el log de API mostró SQLSTATE 42501 porque `service_role` no tiene SELECT en `categories` y `products`. Ejecuta `supabase/migrations/009_service_role_grants.sql` y vuelve a cargar el catálogo para verificar la corrección.

1. Configurar proyecto Supabase aislado, aplicar migraciones 001-009 y verificar cada resultado.
2. Ejecutar pgTAP de checkout, inventario y pagos; anadir pruebas de metricas/roles si se requieren.
3. Ejecutar Auth real: registro duplicado, login correcto/incorrecto, recuperacion, logout, expiracion JWT y correo.
4. Probar Storage, catalogo, CRUD admin, carrito, checkout y resultados de pago con registros persistidos.
5. Ejecutar concurrencia con producto fixture dedicado y conciliar saldo/ledger antes y despues.
6. Instalar/configurar Playwright y probar desktop/tablet/mobile, accesibilidad, consola, red, formularios y botones.
7. Validar errores 4xx/5xx con DB disponible, logs, backups y retencion.
8. Cambiar limitador Auth en memoria por almacenamiento compartido antes de despliegue multiinstancia.
9. Confirmar dominio, HTTPS, CORS, redirects, correo, monitoreo y secretos del entorno destino.

## Riesgos y limites conocidos

- No se ejecutaron pruebas de integracion DB/Storage ni E2E visual en este entorno.
- El limitador Auth en memoria no coordina instancias.
- Las imagenes del catalogo son publicas; no subir contenido privado.
- Los pagos son ficticios y no generan liquidacion financiera.
- El envio esta en COP 0; falta configurar tarifa si cambia el alcance.
- El middleware registra auditoria admin despues de responder; errores de insercion se escriben en logs y no revierten la operacion. Los RPC de roles incluyen auditoria dentro de su transaccion. Para auditoria transaccional integral, hay que cambiar este mecanismo antes de produccion.
