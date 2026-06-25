# 13 — Flujo comercial (planes, alta, facturas)

Convierte el panel en algo **vendible**: el owner/reseller define planes, un cliente
los contrata, y al pagar se activa y se aprovisiona. Usa el motor del core
(`entitlements`, `billing`, gateways) y los repos del alta ya existentes.

## Loop (gateway `manual`, sin credenciales externas)

```
/panel/plans (owner/reseller)
  → crear plan: nombre, precio, ciclo, y entitlements (límite por tipo de servicio)
  → "Contratar" → subscribeManual: suscripción(pending) + entitlements + factura(open)
/panel/invoices
  → "Marcar pagada" → payInvoiceManual: factura paid + pago + suscripción active
       + provisiona un Recurso (db:*) por cada entitlement del plan
```

El cliente queda con sus servicios (visibles en Sitios/Emails/…); los límites del
plan se aplican como **cuota** (ver entitlements + `itemQuota`).

## Repos (`@paneli/db`)

`createPlan` / `listPlans` (plan + `planEntitlements`); `subscribeManual` (compone
`loadPlanWithEntitlements` + `createSubscription` + `saveSubscriptionEntitlements`
+ `createInvoice`); `listInvoices`; `payInvoiceManual` (paid + payment + activa +
crea recursos por entitlement). Todo con scoping por subárbol.

## Pasarelas

- **`manual`** (este flujo): el admin marca la factura como pagada. Día 1, sin
  onboarding (D-010).
- **MercadoPago** (adaptador listo en `@paneli/drivers`): el "Contratar" haría
  `charge` → `redirectUrl` (Checkout Pro) y un **webhook** (`parseWebhook`)
  confirmaría el pago y dispararía la activación. Falta montar la ruta del webhook
  + credenciales del usuario. El motor (`subscribeAndProvision`) ya es agnóstico.

## Pendiente

- Webhook MercadoPago + alta automática (redirect) cuando haya credenciales.
- Cuando el alta corra sobre Nodos reales: usar `subscribeAndProvision` completo
  (placement + executor) en vez de la provisión demo de `payInvoiceManual`.
- Cobro recurrente (cron) y dunning; UI de detalle de factura/suscripción.
