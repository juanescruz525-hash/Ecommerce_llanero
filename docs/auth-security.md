# Autenticación y autorización

## Sesión

Next administra Supabase Auth con `@supabase/ssr`. La sesión viaja en cookies `HttpOnly`, `SameSite=Lax` y `Secure` en producción. El navegador no almacena tokens de acceso; `sessionStorage` solo conserva temporalmente la clave idempotente del checkout.

La web llama al proxy same-origin `/api/auth` y `/api/backend/*`. Los POST validan el encabezado `Origin`; el proxy agrega el access token al request Express. La API valida token vía Supabase Auth y consulta rol/estado actual en `profiles`.

Registro valida nombre, correo, teléfono, contraseña y confirmación, y exige aceptación de términos. El rol de alta se fija a `customer` desde el trigger SQL; metadata de navegador no crea admins. Configura en Auth el callback `/api/auth/callback` y confirmación de correo. Login, recuperación, actualización de contraseña y logout usan el SDK Supabase.

## Roles, protección y RLS

Roles de DB: `customer` y `admin`. `requireAuth` protege endpoints privados; `requireAdmin` valida rol en toda ruta `/admin`. Desactivar un perfil hace que `requireAuth` deniegue solicitudes. La UI/proxy redirige, pero el servidor vuelve a revisar permisos.

RLS y permisos se detallan en [database.md](database.md). Nota: Express usa `service_role`, que evita RLS; los endpoints deben aplicar RBAC y filtros de propietario en cada query/RPC. RLS da defensa adicional a consultas con roles anon/authenticated.

## Crear primer administrador

1. Registrar cliente desde `/register` y confirmar correo.
2. Copiar UUID del usuario confirmado desde Supabase Dashboard → Authentication → Users.
3. Configurar `.env` privado de API y correr `npm run create:admin -- <user-uuid>` desde raíz.
4. El script rechaza usuarios no confirmados y aborta si ya existe un admin. Después, la gestión se realiza en panel con RPC SQL restringidas.

No poner `SUPABASE_SERVICE_ROLE_KEY` en `apps/web`, `NEXT_PUBLIC_*`, navegador o documentos.

## Rate limiting y pruebas

Express aplica limitador general de 120 requests/minuto. Proxy Auth limita en memoria por IP: login 8, registro 5 y recuperación 4 intentos cada 15 minutos. El mapa local solo coordina una instancia; producción multiinstancia necesita almacén compartido.

Pruebas ejecutadas: `npm test` (middleware/validación y rutas admin sin sesión) y `npm run build`. Registro/login reales, recuperación, cookies y expiración JWT requieren Supabase y navegador; están pendientes según [qa-report.md](qa-report.md).
