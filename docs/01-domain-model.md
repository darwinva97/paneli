# 01 — Modelo de dominio

Este es el documento de referencia. Define las entidades y cómo se relacionan.
Si hay duda de nomenclatura, manda este doc.

## Las 5 capas

| Capa | Entidades | Responsabilidad |
|---|---|---|
| **Tenencia** | `Tenant`, `Membership`, `Brand`, `PaymentGateway` | Quién posee y vende. Envuelve todo |
| **Comercial** | `Plan`, `PlanEntitlement`, `Addon`, `Subscription`, `Invoice` | Qué se vende, a quién, por cuánto |
| **Técnico (catálogo)** | `ServiceType`, `CatalogItem` | Qué capacidades existen y se pueden instalar |
| **Recursos** | `Resource` | Lo realmente provisionado (sitio/buzón/BD) |
| **Infra** | `Provider`, `Node`, `NodeCapability` | Dónde corre |

Regla de oro: **lo comercial nunca referencia un Nodo; lo técnico nunca conoce
el precio.** El puente entre ambos es la `Subscription` → genera `Resource`s que
el **Scheduler** coloca en un `Node`.

---

## El principio de los 3 ejes (lee esto dos veces)

Un `Plan` se compone, no se hardcodea. Tiene `PlanEntitlement[]`, uno por
`ServiceType` incluido. Cada entitlement lleva un `limits` (JSON) cuyo *shape* lo
define el `ServiceType`.

```
Plan "Negocio" (precio 49 PEN/mes, revendible, trial 7d)
 ├─ Entitlement: web    → { sites: 10, diskMb: 20000, phpProcs: 8, bandwidthGb: 200 }
 ├─ Entitlement: email  → { mailboxes: 25, storageMb: 10000 }
 ├─ Entitlement: db     → { databases: 10, storageMb: 5000 }
 └─ Entitlement: dns    → { zones: 10 }
```

- **Eje QUÉ** = qué entitlements existen (web, email, db, dns).
- **Eje CUÁNTO** = el `limits` de cada entitlement (multidimensional).
- **Eje COMERCIAL** = precio/ciclo/moneda/visibilidad del Plan.

Agregar `ServiceType: nodejs` ⇒ cualquier Plan puede incluirlo añadiendo un
entitlement, **sin migración de los planes existentes**. Eso es la flexibilidad
que pediste.

---

## Entidades

### Tenencia

**`Tenant`** — owner o reseller. Raíz del árbol multi-tenant.
```
id, parentId (null = owner raíz), kind: owner | reseller,
name, status: active | suspended, createdAt
```

**`Membership`** — un usuario dentro de un tenant con un rol. (Auth de usuarios
aparte; un usuario puede pertenecer a varios tenants.)
```
id, tenantId, userId, role: owner_admin | reseller_admin | staff | customer
```

**`Brand`** — marca blanca por tenant.
```
tenantId, panelDomain (CNAME), displayName, logoUrl, themeId, colors JSON,
supportEmail, legalName, locale
```

**`PaymentGateway`** — pasarela de cobro por tenant.
```
id, tenantId, kind: culqi | stripe | mercadopago | paypal | manual,
credentials (cifradas), isDefault, currency
```

### Comercial

**`Plan`** — lo vendible.
```
id, tenantId (quién lo ofrece), name, description,
price, currency, billingCycle: monthly | yearly | one_time,
trialDays, visibility: public | private,
resellable: bool,            // si un reseller puede revenderlo
wholesalePrice (null si no aplica),
status: active | archived
```

**`PlanEntitlement`** — un tipo de servicio incluido en un plan.
```
id, planId, serviceType (FK a ServiceType.key), limits JSON
```

**`Addon`** — complemento a-la-carte (cubre "servicios personalizados").
```
id, tenantId, name, serviceType, limitsDelta JSON,  // suma a los límites
price, currency, billingCycle, recurring: bool
```

**`Subscription`** — compra activa.
```
id, tenantId (vendedor), customerId (Membership/usuario comprador),
planId, status: pending | active | past_due | suspended | cancelled,
currentPeriodStart, currentPeriodEnd, trialEnd,
gatewayRef (id en la pasarela)
```

**`SubscriptionEntitlement`** — límites efectivos (plan + addons), materializados
para no recalcular en cada chequeo de cuota.
```
subscriptionId, serviceType, effectiveLimits JSON
```

**`Invoice`** / **`Payment`** — facturación.
```
Invoice: id, tenantId, subscriptionId, amount, currency, status:
         draft | open | paid | void | uncollectible, dueAt, lines JSON
Payment: id, invoiceId, gatewayId, amount, status, gatewayTxn, paidAt
```

### Técnico (catálogo)

**`ServiceType`** — la definición de una capacidad. **Enchufable.**
```
key: "web" | "static" | "nodejs" | "python" | "email" | "db" | "dns" | "vps" | "storage",
displayName,
quotaDimensions JSON,   // schema de los límites: p.ej. web → [sites, diskMb, phpProcs, bandwidthGb]
driver,                 // qué provisiona: "agent:web" | "provider:vps" | "agent:email" …
placement: shared | dedicated,   // pool compartido vs VPS propio
requiresCapability      // qué capability del nodo necesita
```

**`CatalogItem`** — marketplace (ver doc 05).
```
id, tenantId (null = global del owner), type: app | theme | addon,
key, displayName, requires: serviceType[],
price, visibility: public | reseller_private | owner_private,
installDriver, version, vendor, revenueShare
```

### Recursos

**`Resource`** — generaliza los `projects`/`databases`/`email_accounts` de hoy.
Vive **o** en un Node (driver `agent`) **o** en un Provider gestionado (driver
`managed`) — por eso `nodeId` y `providerId` son ambos opcionales (uno u otro).
```
id, subscriptionId, serviceType,
nodeId,         // si el driver es `agent` (corre en un VPS)
providerId,     // si el driver es `managed` (Neon/Upstash/S3…)
status: provisioning | active | suspended | error | deleting,
config JSON,    // web → {domain, docPath, phpVersion}; email → {address, quotaMb};
                // object-storage → {bucket, endpoint, region}
externalRef,    // appKey de Unit, id de buzón Stalwart, bucket de R2, db de Neon…
secretRef       // credenciales del recurso (keys S3, connstring Postgres), cifradas
```

### Infra

**`Provider`** — ya existe en Bezenti; se le agrega `tenantId` y `category`.
```
id, tenantId,            // owner (pool mayorista) o reseller (BYO)
category: compute | managed,
kind: hetzner | vultr | digitalocean | linode | custom   // compute
    | neon | supabase | upstash | cloudflare | aws | backblaze | vercel,  // managed
apiToken/credentials (cifrado), config JSON, isActive
```

**`Node`** — ya existe; se le agrega `tenantId` y capacidades.
```
id, tenantId, providerId, name, region, ipPublic, agentUrl, agentToken,
status, diskGbTotal, ramMbTotal, lastHeartbeatAt
```

**`NodeCapability`** — qué tipos de servicio ofrece un nodo.
```
nodeId, serviceType   // web | email | db | dns …
```

---

## ERD (texto)

```
Tenant 1──* Tenant (parentId)            Tenant 1──* Provider 1──* Node 1──* NodeCapability
Tenant 1──* Membership *──1 User         Node *──1 Tenant
Tenant 1──1 Brand                        Subscription 1──* Resource *──1 Node
Tenant 1──* PaymentGateway               Resource *──1 ServiceType
Tenant 1──* Plan 1──* PlanEntitlement *──1 ServiceType
Tenant 1──* Addon                        Subscription 1──* Invoice 1──* Payment
Tenant 1──* Subscription 1──* SubscriptionEntitlement
Tenant 1──* CatalogItem
```

---

## Ciclo de vida (el flujo que lo une todo)

```
1. Registro     → User + Membership(customer) en un Tenant (owner o reseller)
2. Compra       → elige Plan(+Addons) → Subscription(pending) → Invoice(open)
3. Pago         → Pasarela del Tenant cobra → Payment(paid) → Subscription(active)
4. Provisioning → por cada PlanEntitlement, el Scheduler:
                   a. elige Node (región + capacidad libre + capability + tenant)
                   b. llama al driver del ServiceType (agente o provider API)
                   c. crea Resource(active)
5. Uso          → el cliente gestiona sus Resources (portal)
6. Renovación   → fin de periodo → Invoice nueva → cobro → o past_due
7. Impago       → past_due → (dunning) → suspended → Resources suspendidos
8. Cancelación  → cancelled → Resources deleting → liberación de capacidad
```

El paso 4 es el único que toca infra. Todo lo anterior es comercial/datos.

---

## Ejemplos trabajados

**Ejemplo A — Plan compartido (web + correo):** "Negocio" se compra → 1
Subscription → Scheduler elige un nodo `web`+`email` del pool del owner con
capacidad → crea Resource(web) (usuario Linux + app Unit) y los buzones bajo
demanda. Provisioning en segundos.

**Ejemplo B — Reseller revendiendo (mayorista):** un cliente del Reseller compra
el Plan del Reseller (derivado de un Plan revendible del Owner) → Subscription
del Reseller → Scheduler usa el **pool del Owner** → el Owner factura al Reseller
a `wholesalePrice`; el Reseller factura al cliente a su precio.

**Ejemplo C — Reseller con infra propia (BYO):** el Reseller conectó su Provider
(Vultr) → sus Subscriptions colocan Resources en **sus Nodes** → el Owner solo
cobra la licencia/fee del software al Reseller, no la infra.

**Ejemplo D — Servicio dedicado (`vps`):** un Plan con entitlement `vps` →
provisioning `dedicated` → llama a la API del Provider para **crear un VPS** y
corre bootstrap → Resource(vps). Minutos, no segundos.

---

## Estructura de código propuesta

Monorepo (pnpm + turbo), evolucionando el de Bezenti:

```
paneli/
  apps/
    control-plane/   # API multi-tenant (Cloudflare Worker / Hono) — el cerebro
    agent/           # agente Go en cada Node (de Bezenti, casi sin cambios)
    panel/           # panel unificado, render por-tenant (cliente/reseller/owner)
    marketing/       # sitio público (opcional)
  packages/
    db/              # schema + migraciones (Drizzle)
    core/            # dominio: service-types, scheduler, billing, tenancy (pura lógica)
    drivers/         # adaptadores: providers (hetzner/vultr/…), gateways (culqi/…), apps
    auth/            # better-auth multi-tenant
    ui/              # design system + theming (marca blanca)
  docs/
```

`packages/core` y `packages/drivers` son lo nuevo: encapsulan los tres patrones
de adaptadores (ServiceType drivers, Provider drivers, Gateway drivers) que dan
la extensibilidad.
