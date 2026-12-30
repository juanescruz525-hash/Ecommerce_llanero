# Informe QA — E-commerce Llanero

**Fecha de ejecución:** 2026-12-30  
**Alcance real del entorno:** pruebas unitarias y API HTTP sin sesión. No hay `apps/api/.env`, `apps/web/.env.local`, servidor Supabase/PostgreSQL, Supabase CLI, PostgreSQL ni Docker disponibles. Por ello, las pruebas que requieren persistencia real o Auth real están bloqueadas y no se cuentan como exitosas.

## Matriz de pruebas

| ID | Funcionalidad | Caso de prueba | Resultado esperado | Resultado obtenido | Estado |
|---|---|---|---|---|---|
| QA-AUTH-01 | Autenticación | Solicitud protegida sin sesión y bearer token no reconocido | HTTP 401 JSON | Los casos de middleware devolvieron 401 | Aprobado (unitario) |
| QA-AUTH-02 | Autorización | Admin permitido y cliente rechazado | Admin autorizado; cliente HTTP 403 | Prueba del middleware real con proveedor controlado: admin 200 y cliente 403 | Aprobado (unitario) |
| QA-AUTH-03 | Cuentas | Token reconocido de cuenta desactivada | Acceso denegado | HTTP 403, perfil no disponible | Aprobado (unitario) |
| QA-AUTH-04 | Pedidos privados | Usuario distinto consulta pedido | No revelar pedido ajeno | La prueba aislada respondió 404 al usuario distinto | Aprobado (unitario, ruta simulada) |
| QA-AUTH-05 | Registro | Alta válida y correo duplicado con Supabase Auth | Alta correcta; duplicado rechazado | Requiere Supabase Auth configurado | No ejecutado (bloqueado) |
| QA-AUTH-06 | Sesión | Login válido/incorrecto, recuperación, logout y expiración de JWT | Respuestas y redirecciones correctas | Requiere Supabase Auth y navegador/sesión real | No ejecutado (bloqueado) |
| QA-CAT-01 | Validaciones de producto | Precio negativo/fraccionario, stock negativo y slug inválido | Rechazar entradas inválidas | Se rechazaron los cuatro casos con los schemas del backend | Aprobado (unitario) |
| QA-CAT-02 | Categorías | Categoría válida y slug inválido | Aceptar válida y rechazar inválida | Válida conserva `is_active=true`; slug inválido rechazado | Aprobado (unitario) |
| QA-CAT-03 | Checkout dirección | Datos mínimos de entrega y datos incompletos | Aceptar válidos y rechazar inválidos | Schema aceptó dirección completa y rechazó incompleta | Aprobado (unitario) |
| QA-CAT-04 | Catálogo | Paginación, filtro, ordenamiento y rango de precio | Validar parámetros y rechazar límites inválidos | Parámetros válidos parseados; límite, sort y rango incorrectos rechazados | Aprobado (unitario) |
| QA-CAT-05 | Catálogo persistido | Listar/buscar/filtrar/detalle/imágenes/disponibilidad | Respuesta coincide con registros y Storage | No se pudo consultar Supabase/PostgreSQL/Storage | No ejecutado (bloqueado) |
| QA-INV-01 | Inventario | Entradas, salidas, ajustes y ledger | Saldo y movimientos consistentes | Requiere ejecutar RPCs en PostgreSQL | No ejecutado (bloqueado) |
| QA-INV-02 | Inventario | Salida mayor al saldo y venta sin unidades | Rechazo y saldo intacto | Requiere producto y base de datos de prueba | No ejecutado (bloqueado) |
| QA-INV-03 | Concurrencia | 30 salidas sobre 12 unidades y conciliación | Exactamente 12 aceptadas; ledger conciliado | `npm run test:inventory:concurrency` terminó antes de correr: faltan URL, service key e IDs de fixture | No ejecutado (bloqueado) |
| QA-CART-01 | Carrito | Agregar, cambiar y eliminar líneas; subtotal y total | Cambios persistidos y total recalculado | Requiere usuario autenticado y base de datos | No ejecutado (bloqueado) |
| QA-CHECKOUT-01 | Checkout | Precio servidor, cantidades, dirección e idempotencia | Pedido y total según DB; sin duplicados | Requiere PostgreSQL y sesión real | No ejecutado (bloqueado) |
| QA-PAY-01 | Pagos | Aprobado, rechazado, cancelado, pendiente y expirado | Estado servidor y pedido sincronizados | No se ejecutó RPC de pago contra PostgreSQL | No ejecutado (bloqueado) |
| QA-PAY-02 | Pagos | Reintento idempotente, monto manipulado e inventario | Duplicado inocuo; monto alterado rechazado; stock solo al aprobar | Requiere DB y fixture de pedido/pago | No ejecutado (bloqueado) |
| QA-ADMIN-01 | Rutas admin | 52 rutas privadas GET/POST/PATCH/PUT/DELETE sin bearer | Todas HTTP 401 con JSON antes de operar | 52/52 rutas privadas devolvieron 401 y `application/json` contra Express real; `/health` devolvió 200 JSON | Aprobado (integración HTTP) |
| QA-ADMIN-02 | Administración | CRUD de productos/fotos/categorías e inventario | Escritura persistida y auditoría | No se pudo conectar con DB ni Storage | No ejecutado (bloqueado) |
| QA-ADMIN-03 | Administración | Pedidos, cancelaciones, usuarios/roles y reportes | Reglas y datos de PostgreSQL aplicados | Requiere DB y perfiles reales | No ejecutado (bloqueado) |
| QA-DB-01 | Integridad/RLS | Migraciones y políticas | Migraciones aplicadas con RLS activo | Usuario indica que ejecutó 001–008; no se pudieron verificar directamente desde este entorno | No verificado |
| QA-DB-02 | Permisos API | Lectura de catálogo con service_role | Categorías y productos legibles por API | Error PostgreSQL 42501 en categories/products; migración 009_Service_role_grants.sql añadida, falta ejecutarla y repetir | Pendiente |
| QA-HTTP-01 | API | Contratos exitosos, códigos 2xx/4xx/5xx y errores de DB | JSON y códigos consistentes por operación | Se verificó 401 JSON en admin; respuestas de éxito dependen de DB no disponible | Parcial; éxito no ejecutado |
| QA-TECH-01 | Build | TypeScript API y build Next.js | Compilación limpia | `npm run build` finalizó con código 0 | Aprobado |
| QA-TECH-02 | Suite disponible | Middleware y schemas | Sin fallos | `npm test`: 11/11 pruebas aprobadas | Aprobado |
| QA-UI-01 | Responsive/E2E | Vistas en móvil/tablet/escritorio, formularios, consola y red | Sin overflow/errores; flujos navegables | Playwright no está instalado y no existe navegador de prueba configurado | No ejecutado (bloqueado) |
| QA-SRV-01 | Errores del servidor | Operaciones reales, logs y fallos de Supabase | Errores controlados sin filtración de secretos | El servidor inició para pruebas HTTP; fallos de operaciones DB no se pudieron provocar sin DB | No ejecutado (bloqueado) |

## Ejecuciones realizadas

- `npm test`: **11 aprobadas, 0 fallidas**. Incluye middleware de autorización, cuenta inactiva, aislamiento de pedido en un handler controlado y schemas Zod.
- Integración HTTP con Express real: **52/52 rutas privadas de cliente/admin rechazaron solicitudes anónimas con HTTP 401 y JSON**; `/health` respondió 200 JSON. Se usaron claves placeholder y una URL local sin servicio; no se mandó ninguna operación autenticada.
- `npm run build`: **API y frontend compilados correctamente**.
- `npm run test:inventory:concurrency`: **bloqueado antes de ejecutar casos** por falta de configuración Supabase y fixture.
- Playwright/Supertest no están instalados. La comprobación UI/responsive no se ejecutó.

## Errores y limitaciones pendientes

1. Falta configurar un proyecto Supabase de pruebas, aplicar migraciones 001–009 y proveer perfiles/productos dedicados para probar integración, RLS, Storage, Auth, pedidos, pagos y conciliación.
2. La suite actual no automatiza con navegador los flujos visuales responsive ni inspecciona consola del navegador.
3. No se verificaron respuestas exitosas de las operaciones administrativas ni estados de pago contra la base de datos.
4. La prueba de concurrencia está implementada, pero requiere `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `INVENTORY_TEST_PRODUCT_ID` e `INVENTORY_TEST_ACTOR_ID`.

**Conclusión:** el código compila y las pruebas unitarias/API anónima ejecutadas pasan. La verificación integral solicitada **no puede declararse completada**: las pruebas de integración con base de datos/Auth/Storage y E2E del navegador siguen pendientes por falta de entorno de prueba.
