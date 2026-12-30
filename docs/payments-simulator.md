# Pasarela de pagos simulada

Todos los pagos son ficticios. El proveedor persistido es `simulation`; no hay conexión a bancos, adquirentes ni procesadores y no se genera movimiento financiero. La UI no solicita PAN, CVV, usuario PSE ni credenciales.

## Flujo y estados

Checkout crea pedido `pending_payment` y pago `pending`. La vista `/pago/:transactionId` inicia `processing`; el backend resuelve el escenario y PostgreSQL valida propietario, importe COP, referencia al pedido, expiración e inventario. Solo `approved` descuenta inventario y confirma el pedido transaccionalmente. Rechazo, cancelación y expiración dejan el saldo intacto.

Métodos: `card_credit`, `card_debit`, `pse`, `bank_transfer`. Estados: `pending`, `processing`, `approved`, `rejected`, `cancelled`, `expired`.

Claves de idempotencia y UUID de transacción evitan doble confirmación. Eventos se registran en `payment_events`. Las pendientes vencen a los 15 minutos; la API corre sweep cada minuto y las consultas/admin también pueden dispararlo.

## Configurar escenarios en desarrollo

En `apps/api/.env`:

```dotenv
PAYMENT_SIMULATOR_TEST_MODE=true
PAYMENT_SIMULATOR_DEFAULT_RESULT=approved
```

El selector solo funciona fuera de producción con test mode activo. El navegador envía una intención de escenario de test, nunca una señal confiable de cobro; el servidor valida y persiste el resultado. Test mode debe quedar `false` fuera de pruebas.

## Pruebas

pgTAP: `supabase/tests/007_simulated_payments.sql`. Requiere PostgreSQL/Supabase local. En esta sesión no hubo DB configurada, así que los escenarios persistidos no se ejecutaron. El detalle está en [qa-report.md](qa-report.md).
