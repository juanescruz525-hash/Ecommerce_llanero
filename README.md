# Tienda Llanera
WEB: https://ecommerce-llanero-web.onrender.com
E-commerce monotienda para artículos de los Llanos Orientales. Monorepo con Next.js, React, TypeScript, API REST Express y Supabase PostgreSQL, Auth y Storage. Moneda configurada: COP. El pago es una simulación sin cobros ni conexiones bancarias.

## Requisitos

- Node.js 20.9+ y npm.
- Proyecto Supabase con Auth, PostgreSQL y Storage.
- Aplicar PostgreSQL 001–009 antes de iniciar las rutas de negocio.

## Instalación local

1. Clona el repositorio y ejecuta `npm install` en su raíz.
2. Copia `apps/api/.env.example` a `apps/api/.env` y `apps/web/.env.example` a `apps/web/.env.local`.
3. Reemplaza todos los valores de ejemplo por los de tu proyecto Supabase. No copies la clave service role al frontend.
4. En Supabase Auth configura la URL local `http://localhost:3000` y el redirect `http://localhost:3000/api/auth/callback`. Habilita confirmación de correo para registro.
5. Ejecuta en el SQL Editor, en orden, `supabase/migrations/001_initial_schema.sql` hasta `010_fix_simulated_payment_currency.sql`.
6. Inicia API y web en terminales separadas:

   ```bash
   npm run dev:api
   npm run dev:web
   ```

7. Abre `http://localhost:3000`. La API local usa `http://localhost:4000`.

### Variables de entorno

`apps/api/.env` (solo servidor):

```dotenv
PORT=4000
WEB_ORIGIN=http://localhost:3000
SUPABASE_URL=https://YOUR_PROJECT.supabase.co
SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY=YOUR_PRIVATE_SERVICE_ROLE_KEY
PAYMENT_SIMULATOR_TEST_MODE=true
PAYMENT_SIMULATOR_DEFAULT_RESULT=approved
```

`apps/web/.env.local`:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
SUPABASE_URL=https://YOUR_PROJECT.supabase.co
SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
API_URL=http://localhost:4000
```

`NEXT_PUBLIC_*` solo debe contener valores publicables. `SUPABASE_SERVICE_ROLE_KEY` existe únicamente en API/scripts de servidor. Usa nombres de proyecto y claves ficticios en documentación; no publiques `.env` ni `.env.local`.

## Primer administrador

1. Inicia la aplicación, registra una cuenta desde `/register` y confirma su correo.
2. Obtén el UUID de esa cuenta confirmada en Supabase Dashboard → Authentication → Users.
3. Con el `.env` de API configurado, ejecuta desde la raíz:

   ```bash
   npm run create:admin -- UUID_DEL_USUARIO
   ```

   El script solo promueve una cuenta confirmada y solo si todavía no hay administrador. No hay credenciales iniciales predeterminadas.

## Pruebas y compilación

```bash
npm test
npm run build
```

La prueba de concurrencia de inventario requiere una base de pruebas y las variables `INVENTORY_TEST_PRODUCT_ID` e `INVENTORY_TEST_ACTOR_ID`, además de URL y service key en el entorno. Usa un producto dedicado. Las pruebas pgTAP se ejecutan con Supabase CLI mediante `supabase test db` después de aplicar migraciones.

Consulta [docs/qa-report.md](docs/qa-report.md) para evidencia de ejecuciones. El estado actual no es una certificación de liberación: las pruebas de integración con Supabase y el E2E visual siguen pendientes.

## Funcionalidades

- Catálogo con búsqueda, categorías, detalle e imágenes Supabase Storage.
- Registro, login, recuperación, perfil y pedidos con Supabase Auth.
- Carrito persistido por usuario y checkout con importe calculado por el servidor.
- Pasarela exclusivamente ficticia y escenarios de prueba controlados por entorno.
- Inventario transaccional con movimientos auditables y conciliación.
- Panel administrativo en `/admin` con resumen, catálogo, categorías, inventario, pedidos, clientes, pagos, auditoría y reportes.

## Documentación

- [Arquitectura](docs/architecture.md)
- [Modelo de datos, estados y RLS](docs/database.md)
- [API REST](docs/api.md)
- [Seguridad y autenticación](docs/auth-security.md)
- [Checkout](docs/checkout.md)
- [Inventario](docs/inventory.md)
- [Simulador de pagos](docs/payments-simulator.md)
- [Guía del panel](docs/admin-dashboard.md)
- [Informe QA](docs/qa-report.md)
- [Informe de seguridad y calidad de liberación](docs/release-security-quality.md)

## Limitaciones conocidas

No se ejecutó contra una instancia Supabase real en este entorno. Por eso no están comprobados aquí el flujo completo de Auth, escrituras y RLS, Storage, transacciones SQL, pagos persistidos, inventario concurrente ni responsive/console con navegador. Los pagos no mueven dinero; envío cuesta COP 0 de forma configurada; el limitador de Auth de Next usa memoria local y requiere almacén compartido en despliegue multiinstancia.
