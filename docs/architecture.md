# Arquitectura

## Componentes

```text
Navegador ── Next.js (UI + rutas server-side/proxy) ── REST ── Express API
    │               │                                    │
 Supabase Auth   cookies HttpOnly                   Supabase Auth getUser
                    │                                    │
                    └──────── token validado ───────── PostgreSQL / Storage
```

- `apps/web`: Next.js/React/TypeScript, vistas públicas y administración, sesión Auth server-side y proxy same-origin a la API.
- `apps/api`: Express, endpoints REST, Zod, RBAC y llamadas a PostgreSQL/Storage con clave privada solo en servidor.
- Supabase: PostgreSQL, Auth y Storage. Los flujos críticos de compra e inventario viven en funciones transaccionales SQL.

## Organización

- `apps/web/app`: rutas/páginas de tienda, autenticación, checkout y panel.
- `apps/web/components`: componentes reutilizables.
- `apps/web/lib`: SDK de sesión y cliente REST.
- `apps/web/app/api`: callback Auth y proxy a Express.
- `apps/api/src/routes`: composición de endpoints.
- `apps/api/src/controllers`: control de request/response.
- `apps/api/src/services` y `repositories`: lógica y persistencia separadas donde el flujo lo requiere.
- `apps/api/src/validators`: esquemas Zod.
- `apps/api/src/middlewares`: autenticación, rol, errores y carga segura de imágenes.
- `supabase/migrations`: esquema, RLS y operaciones transaccionales.
- `supabase/tests`: pruebas pgTAP; `apps/api/scripts`: pruebas unitarias, integración HTTP y utilidades operativas.
- `docs`: instalación, API, esquema, seguridad y QA.

## Flujo de seguridad y compra

El navegador conserva sesión en cookies HttpOnly y no recibe `service_role`. El proxy de Next reenvía el bearer token a Express; Express consulta usuario y rol vigente en cada operación privada. Cada ruta admin vuelve a verificar rol en backend.

Checkout toma `address_id`, `payment_method` y clave idempotente. PostgreSQL consulta carrito, precios y stock y crea orden/pago pendientes. El simulador no contacta entidades financieras. Una RPC del servidor valida monto, proveedor, expiración y existencias; si aprueba, confirma pedido y descuenta inventario en una transacción. Los demás resultados no descuentan stock.

## Decisiones y estado

La tienda es única y usa COP. Envío está configurado actualmente a COP 0. El entorno no tiene integración con pagos reales. La API usa `service_role`, que evita RLS, así que autorización y filtros de propiedad en Express son obligatorios; RLS actúa como defensa para accesos con roles públicos/autenticados. Las pruebas ejecutadas/pedientes están detalladas en [qa-report.md](qa-report.md). Este estado no acredita listo para producción.

Para rutas, cuerpos y respuestas, ver [api.md](api.md). Para entidades, estados y RLS, ver [database.md](database.md).
