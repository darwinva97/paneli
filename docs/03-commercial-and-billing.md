# 03 — Comercial y billing

Cómo se construyen los planes, cómo se cobra, y cómo se cobra **por tenant**
(owner y cada reseller con su propia pasarela).

## Builder de planes (dinámico, sin código)

El admin/reseller construye un `Plan` en UI:

1. **Datos comerciales:** nombre, precio, moneda, ciclo (mensual/anual/único),
   trial, visibilidad, ¿revendible?, precio mayorista.
2. **Entitlements:** agrega tipos de servicio. Por cada uno, la UI genera el
   formulario de límites **a partir de `ServiceType.quotaDimensions`** (por eso es
   genérico: un tipo nuevo aparece solo en el builder).
3. **Complementos compatibles:** opcionalmente, qué `Addon`s se pueden comprar
   sobre este plan.

Resultado: `Plan` + `PlanEntitlement[]`. Cero hardcode de "Starter/Pro/Business".

### Ejemplo de definición de plan

```jsonc
{
  "name": "Negocio", "price": 49, "currency": "PEN", "billingCycle": "monthly",
  "trialDays": 7, "visibility": "public", "resellable": true, "wholesalePrice": 20,
  "entitlements": [
    { "serviceType": "web",   "limits": { "sites": 10, "diskMb": 20000, "phpProcs": 8, "bandwidthGb": 200 } },
    { "serviceType": "email", "limits": { "mailboxes": 25, "storageMb": 10000 } },
    { "serviceType": "db",    "limits": { "databases": 10, "storageMb": 5000 } },
    { "serviceType": "dns",   "limits": { "zones": 10 } }
  ]
}
```

## Complementos (Add-ons) = servicios personalizados

A-la-carte, suman a los límites de la suscripción (`limitsDelta`):

| Ejemplo | serviceType | limitsDelta | Cobro |
|---|---|---|---|
| +5 buzones | email | `{ mailboxes: +5 }` | recurrente |
| +20 GB disco | web | `{ diskMb: +20000 }` | recurrente |
| IP dedicada | web | `{ dedicatedIp: 1 }` | recurrente |
| Migración asistida | — | `{}` (servicio humano) | único |
| App de pago (tema/plugin) | — | vía CatalogItem | único |

Los "servicios personalizados" que mencionaste = `Addon`s (recurrentes o únicos)
+ ítems de pago del marketplace (doc 05).

## Cómputo de límites efectivos

```
SubscriptionEntitlement.effectiveLimits[serviceType]
  = Plan.entitlement(serviceType).limits
  + Σ Addons(serviceType).limitsDelta de la suscripción
```

Se materializa al activar/cambiar la suscripción. Los chequeos de cuota (crear un
sitio, un buzón…) leen de aquí — O(1), sin recomputar.

## Ciclo de facturación

```
crear Subscription(pending) ─▶ Invoice(open) ─▶ cobro pasarela
   │ éxito → Subscription(active), Invoice(paid), provisiona Resources
   │ trial → active sin cobro hasta trialEnd
   ▼ fin de periodo (cron)
 renovar → Invoice nueva → cobro
   │ falla → past_due → reintentos (dunning: día 1,3,7) → suspended
   ▼
 suspended → Resources suspendidos (Unit/Stalwart cortan, archivos intactos)
   │ pago → reactiva
   ▼ tras N días → cancelled → Resources deleting (con periodo de gracia)
```

- **Prorrateo** en upgrades/downgrades de plan o add-ons (crédito/cargo parcial).
- **Suspensión** = cortar servicio sin borrar datos (reversible). **Cancelación**
  = liberar recursos (con gracia + backup previo).

## Pasarelas por tenant (cobro agnóstico)

Mismo patrón de adaptadores que los proveedores. Cada `Tenant` configura su(s)
`PaymentGateway`.

**Interfaz** (`packages/drivers/gateways`):
```
createCustomer(tenant, user) → ref
charge(invoice, method) → { txnId, status }
createSubscription(plan) → subRef        // si el gateway maneja recurrencia
webhook(event) → actualiza Invoice/Payment/Subscription
refund(payment, amount)
```

**Orden de implementación (D-010):**
1. **`manual`** — día 1, cero onboarding: Yape/PLIN/transferencia/efectivo; el
   admin marca la factura pagada. Sirve para vender sin integrar nada.
2. **MercadoPago** — primer adaptador automático. El más fácil para **persona
   natural/profesional con negocio** en LatAm (sin empresa formal); tarjetas +
   Yape en Perú vía Checkout.
3. Después: **Culqi**, **Stripe** (internacional), **PayPal**.

La interfaz es agnóstica: el motor de billing no asume ninguna pasarela.

## Flujo de dinero con resellers

```
Cliente final ──paga (precio del reseller)──▶ Pasarela del RESELLER
Reseller      ──paga (wholesalePrice o fee)─▶ Pasarela del OWNER
```

- **Reseller mayorista:** el Owner le factura el `wholesalePrice` de cada
  suscripción que el reseller activó sobre el pool del Owner.
- **Reseller BYO:** el Owner le factura una **licencia/fee** del software (no la
  infra, que es del reseller). Modelo a elegir: por reseller, por cliente activo,
  o por % — configurable.

## Lo que NO hace billing (para acotar)

No es un ERP. Sin contabilidad fiscal completa, multi-moneda avanzada, ni
impuestos por jurisdicción más allá de un campo `tax`/IGV configurable. Si hace
falta, se integra con un externo. El objetivo: **cobrar, renovar, suspender** de
forma confiable.
