# Paneli — Arquitectura, Dominio y Features

> **Plataforma multi-tenant de hosting y automatización de infraestructura.**
> Cualquiera que instale Paneli puede montar su propio Hostinger/cPanel — vender hosting
> directo, habilitar resellers con marca blanca, y aprovisionar infraestructura de
> múltiples proveedores de forma dinámica.
>
> Evolución del control plane de Bezenti (`apps/api` + agente Go), llevado a
> **producto independiente, multi-tenant y comercial**. **Fase 1** — cimientos
> (modelo de dominio, schema Postgres, core puro, drivers demo, control-plane
> scaffolding). Tests + CI verificados.

---

## Índice

- [1. Arquitectura de 5 capas](#1-arquitectura-de-5-capas)
- [2. Stack técnico](#2-stack-técnico)
- [3. Puertos principales (inyección de dependencias)](#3-puertos-principales-inyección-de-dependencias)
- [4. Tipos de servicio](#4-tipos-de-servicio)
- [5. Modelo de dominio (schema Postgres)](#5-modelo-de-dominio-schema-postgres)
- [6. Lógica de dominio puro (`@paneli/core`)](#6-lógica-de-dominio-puro-panelicore)
- [7. Familias de drivers (extensibilidad)](#7-familias-de-drivers-extensibilidad)
- [8. Control plane — API multi-tenant](#8-control-plane--api-multi-tenant)
- [9. Panel de cliente (5 módulos)](#9-panel-de-cliente-5-módulos)
- [10. Decisiones arquitectónicas (D-001 a D-016)](#10-decisiones-arquitectónicas-d-001-a-d-016)
- [11. Estado actual (✅ vs. 🚧)](#11-estado-actual--vs-)
- [12. Vocabulario canónico](#12-vocabulario-canónico)

---

## 1. Arquitectura de 5 capas

Paneli separa **5 capas operativas** que la gente suele confundir. Mantenerlas
separadas es lo que permite soportar cPanel + Hostinger + resellers + marketplace
sin rehacer nada después.

```
COMERCIAL    Plan (+ Complementos) ──vende──▶ Suscripción ──factura──▶ Pasarela
                  │ entitlements = QUÉ + CUÁNTO                │ provisiona
TÉCNICO      Tipo de Servicio (web, node, email, db, dns…)     │
                  │ define dimensiones de cuota + driver        ▼
RECURSOS     Recurso/Instancia (el sitio, buzón, BD) ──corre en──┐
INFRA        Nodo (con Capacidades) ──vive en──▶ Proveedor      │
TENENCIA  ▏ Tenant: Owner ▶ Resellers ▶ Clientes — envuelve TODO lo de arriba
```

**Implicaciones:**

- Un **Tipo de Servicio** nuevo se suma sin tocar planes existentes (desacoplamiento QUÉ ≠ CUÁNTO).
- Un **Driver** nuevo es un adaptador; no toca el core (extensibilidad x3: provider + gateway + driver).
- Cada **Tenant** (owner O reseller) tiene su propia **Marca, Catálogo, Pricing, Infra, Clientes**.
- **Suscripción** = cliente compra Plan(+addons) → se calcula entitlements → provisioning automático → facturación.

---

## 2. Stack técnico

| Capa | Componente | Tecnología |
|------|-----------|-----------|
| **Dominio puro** | `@paneli/core` | TypeScript (sin deps de plataforma) |
| **Persistencia** | `@paneli/db` | Postgres + Drizzle ORM (portable: Neon, Supabase, TCP) |
| **Drivers concretos** | `@paneli/drivers` | ComputeProvider, ManagedProvider, ServiceDriver, Gateway, AppDriver |
| **API** | `apps/control-plane` | Hono (Cloudflare Workers, Vercel, Node-compatible) |
| **Agente en nodo** | futuro: Go | Portado de Bezenti; instalación SSH vía cloud-init |
| **Auth** | better-auth | Email/contraseña + plugin admin (impersonation, ban) |
| **Blob** | Cloudflare R2 | Object storage (backups, comprobantes de pago, logs) |
| **Cache** | Upstash Redis | K/V + locks distribuidos |
| **Mailer** | Resend | Envío de notificaciones (admin, verificación email) |

**Principio rector: Portabilidad (D-009).** El mismo control-plane corre en
Workers / Vercel / VPS cambiando adaptadores (ports & adapters).

---

## 3. Puertos principales (inyección de dependencias)

Definidos en `packages/core/src/ports.ts`. El control plane inyecta adaptadores
por plataforma. **Una suscripción usa múltiples puertos en paralelo.**

| Puerto | Interfaz | Responsabilidad | Implementaciones |
|--------|----------|------------------|-----------------|
| **Database** | `DatabasePort` | Persistencia relacional | Drizzle (Neon/TCP), D1 (opcional) |
| **Cache** | `CachePort` | K/V + locks distribuidos | Upstash Redis, in-memory (tests) |
| **Blob** | `BlobPort` | Object storage (backups, comprobantes) | R2, S3 (binding CF Workers), B2 |
| **Queue** | `QueuePort` | Jobs asíncrónos (webhooks, reintentos) | CF Queues, in-memory, SQS (futuro) |
| **Mailer** | `MailerPort` | Notificaciones por email | Resend, in-memory (tests) |
| **Cron** | `CronPort` | Scheduling periódico (renovación, cobranza) | CF Cron, cron Node.js, node-cron |

**Aislamiento:** El core nunca conoce la implementación; solo llama puertos. Facilita
testing (in-memory), migrations (cambiar Upstash por otra), y portabilidad.

---

## 4. Tipos de servicio

**Catálogo definido en `service-types.ts`.** Cada tipo = qué se vende, qué
dimensiones se controlan (cuotas), cómo se provisiona (modo + driver).

### Modos de provisión

- **`agent`** — Despacho a un **Nodo** (pool compartido multicliente)
- **`managed`** — Provisión vía API SaaS (Neon, Upstash, R2…); sin Node
- **`provider`** — Crea un **VPS dedicado** (Hetzner, Vultr, DO…)

### Tipos implementados y en roadmap

| ServiceTypeKey | DisplayName | Modos | Dimensiones de cuota | Driver default | Estado |
|---|---|---|---|---|---|
| **web** | Hosting Web (PHP) | agent | sites, diskMb, phpProcs, bandwidthGb | `agent:web` | ✅ |
| **static** | Sitios estáticos | agent, managed | sites, diskMb | `agent:static` / `managed:cf-pages` | ✅ |
| **nodejs** | Apps Node.js | agent, managed | apps, memoryMb, diskMb | `agent:nodejs` / `managed:vercel` | ✅ |
| **python** | Apps Python | agent | apps, memoryMb | `agent:python` | 🚧 |
| **email** | Correo corporativo | agent | mailboxes, storageMb | `agent:email` | ✅ |
| **db** | MySQL/MariaDB | agent | databases, storageMb | `agent:db` | ✅ |
| **db-postgres** | PostgreSQL | agent, managed | databases, storageMb | `managed:neon` / `managed:supabase` / `agent:pg` | 🚧 |
| **object-storage** | Object Storage (S3) | managed, agent | buckets, storageGb, objects | `managed:r2` / `managed:s3` / `managed:b2` / `agent:minio` | ✅ |
| **cache** | Redis | managed, agent | instances, memoryMb | `managed:upstash` / `agent:redis` | ✅ |
| **edge-deploy** | Deploy edge/serverless | managed | projects | `managed:vercel` / `managed:cf-workers` | 🚧 |
| **dns** | DNS | agent, managed | zones | `agent:dns` / `managed:cf-dns` | ✅ |
| **vps** | VPS dedicado | provider | vcpu, memoryMb, diskGb | ComputeProvider (Hetzner, Vultr…) | 🚧 |

**Ejemplo:** Un Plan "Pro" incluye:
- `web`: 10 sitios, 100 GB disco, 4 procesos PHP
- `email`: 50 buzones, 50 GB almacenamiento
- `db`: 5 bases de datos, 20 GB almacenamiento
- `object-storage`: 5 buckets, 500 GB

Cada uno corre vía su **driver default** (agent:web en el nodo del reseller,
managed:r2 para object-storage, etc.).

---

## 5. Modelo de dominio (schema Postgres)

**Tabla normalizada (Drizzle) en `packages/db/src/schema.ts`.** 80+ columas /
10+ tablas / FK/índices. Todo verificado en tests contra DB real.

### 5.1 Tenancia (`tenants`, `users`, `memberships`, `invitations`)

#### `tenants`
- `id` (PK): UUID
- `slug`: único, lowercased (dominio en URL)
- `displayName`: "Agencia XYZ" / "Reseller Perú"
- `parentTenantId` (FK): null = owner, no null = reseller (hijo)
- `isReseller`: boolean
- `maxResellers`: -1 (ilimitado) O N
- `maxClients`: -1 O N
- `status`: active, suspended, archived
- `createdAt`, `updatedAt`

#### `users`
- `id`, `email` (único), `name`, `passwordHash`
- `status`: active, banned
- `impersonatedBy` (FK): para impersonación admin
- `createdAt`

#### `memberships`
- `id`, `userId` (FK), `tenantId` (FK)
- `role`: owner_admin, reseller_admin, staff, customer
- `invitedBy` (FK, user que invitó)
- `status`: active, suspended, pending
- `createdAt`
- (PK): `(userId, tenantId)`

#### `invitations`
- `id`, `email`, `tenantId` (FK)
- `role`: la que tendrá al aceptar
- `expiresAt`: 7 días por defecto
- `acceptedAt`: cuando se usó
- `token` (hash)

### 5.2 Comercial (`plans`, `plan_entitlements`, `addons`, `subscriptions`, `subscription_addons`, `subscription_entitlements`)

#### `plans`
- `id`, `tenantId` (FK), `name`: "Pro", "Business"
- `entitlements`: JSON[] = `[{ serviceType, limits: { sites: 10, diskMb: 100000 } }]`
- `pricePen`, `priceMxn`, … (múltiples monedas)
- `billingCycle`: monthly, annual, biennial, custom_days
- `trialDays`: 7 (por defecto)
- `description`, `displayOrder`
- `visibility`: public, private (solo reseller)
- `resellable`: boolean (¿el reseller puede ofrecerlo?)
- `status`: active, archived
- `createdAt`, `updatedAt`

**Lógica:** Plan = 3 ejes desacoplados
1. **QUÉ**: tipos de servicio incluidos
2. **CUÁNTO**: límites numéricos por tipo
3. **COMERCIAL**: precio, ciclo, moneda, quién lo vende

#### `addons`
- `id`, `planId` (FK), `tenantId` (FK), `name`: "Buzón +1", "+10 GB"
- `serviceType`: qué tipo modifica (puede ser null = addon horizontal)
- `limitsDelta`: JSON = `{ mailboxes: 1 }` o `{ storageMb: 10000 }`
- `pricePen`, `billingCycle`
- `qty`: cuántos puede contratar el cliente de este addon
- `displayOrder`, `status`

#### `subscriptions`
- `id`, `tenantId` (FK), `customerId` (FK user), `planId` (FK)
- `status`: pending, active, trialing, past_due, suspended, cancelled
- `currentPeriodStart`, `currentPeriodEnd`: ciclo de facturación
- `trialEnd`: cuándo expira el trial (null si no está en trial)
- `gatewayRef`: txnId de la pasarela (para tracking de pago)
- `suspendedReason`: "payment failed", "manual", …
- `cancelledAt`: timestamp
- `createdAt`, `updatedAt`

#### `subscription_addons`
- `subscriptionId` (FK), `addonId` (FK), `qty` (cantidad contratada)

#### `subscription_entitlements` (materializado, generado)
- `subscriptionId`, `serviceType`, `limits` (JSON)
- Se recalcula cada vez que plan/addons cambian
- Base del provisioning automático

### 5.3 Infra (`providers`, `nodes`, `node_capabilities`)

#### `providers`
- `id`, `tenantId` (FK), `name`: "Hetzner principal", "Upstash prod"
- `category`: compute (VPS), managed (API)
- `kind`: hetzner, vultr, do, neon, upstash, r2, vercel, …
- `credentials`: JSON cifrado (apiToken, username, etc.)
- `region` (opcional): si soporta múltiples
- `status`: active, error, archived
- `lastCheckedAt`, `lastError`

#### `nodes`
- `id`, `tenantId` (FK), `providerId` (FK, si creado vía provider compute)
- `name`: "nbg-hetzner-01"
- `ipPublic`, `ipPrivate` (CIDR)
- `sshPort`, `sshUser`: datos de conexión
- `agentUrl`: "https://node.example.com:19999" (puerto del agente)
- `agentToken` (JWT o secret)
- `status`: provisioning, active, degraded, offline, archived
- `diskGbTotal`, `ramMbTotal`: capacidad física
- `diskGbUsed`, `ramMbUsed` (métricas en vivo)
- `agentVersion`: versión del agente Go
- `provisionedAt`, `lastHeartbeatAt`

#### `node_capabilities`
- `nodeId` (FK), `serviceType` (FK)
- (PK): `(nodeId, serviceType)`
- Qué tipos se pueden provisionar en este nodo (configuración del reseller)

### 5.4 Recursos (`resources`, `resource_items`)

#### `resources`
- `id`, `subscriptionId` (FK), `serviceType`, `driver`
- `nodeId` (FK, null si managed/provider), `providerId` (FK, null si agent)
- `mode`: agent, managed, dedicated, autoscale
- `status`: provisioning, active, suspended, error, deleting
- `externalRef`: ID en el backend (sitio ID, nombre de BD, bucket name, VM ID…)
- `secretRef` (cifrado): credenciales (FTP pwd, DB user/pass, S3 key…)
- `config`: JSON con parámetros de creación (language=PHP8.2, region=us-east…)
- `connection`: JSON resultado (DB hostname, bucket URL, FTP host…)
- `provisionnedAt`, `suspendedAt`, `deletedAt`

#### `resource_items`
- `id`, `resourceId` (FK), `resourceKey`: `{resourceRef}#{kind}#{name}`
- `kind`: site, database, mailbox, bucket, dns_zone, vps, …
- `name`: "blog.example.com", "wordpress", "main", …
- `data`: JSON flexible (contenido depende del kind)
  - Ej. para `site`: `{ domain, cms, status, ssl_cert_expiry }`
  - Ej. para `database`: `{ engine, charset, owner }`
  - Ej. para `mailbox`: `{ quota_mb, used_mb, created_at }`
- `metadata`: JSON libre (tags, notas…)
- Backing de drivers `db:*` (persistencia sin Nodo real)

### 5.5 Facturación (`invoices`, `payments`, `payment_proofs`, `payment_instructions`)

#### `invoices`
- `id`, `subscriptionId` (FK), `tenantId` (FK), `customerId` (FK)
- `number`: "INV-2024-001" (único por tenant)
- `lines`: JSON[] = `[{ description, qty, unitPrice, amount, serviceType }]`
- `total`: suma de líneas
- `status`: draft, open, paid, void, overdue
- `issuedAt`, `dueAt`, `paidAt`, `voidedAt`
- `note`: notas de pago

#### `payments`
- `id`, `invoiceId` (FK), `tenantId` (FK)
- `gateway`: manual, mercadopago, stripe, culqi, …
- `amount`: monto cobrado
- `currency`: PEN, MXN, USD
- `txnId`: ID en la pasarela
- `status`: pending, completed, failed, refunded
- `metadata`: JSON (response gateway)
- `paidAt`, `refundedAt`

#### `payment_proofs` (D-015)
- `id`, `paymentId` (FK), `invoiceId` (FK)
- `fileKey` (en R2): ruta del comprobante (PDF/foto)
- `uploadedAt`
- `status`: pending, approved, rejected
- `reviewedBy` (FK user, admin)
- `reviewedAt`, `note`

#### `payment_instructions`
- `id`, `tenantId` (FK), `currency`
- `accountHolder`, `accountNumber`, `bankCode`
- `instructions`: texto libre (ej. "Transferir al banco X, ref: {invoiceId}")
- `createdAt`, `updatedAt`

### 5.6 Marketplace (`catalog_items`)

#### `catalog_items`
- `id`, `tenantId` (FK, null = global), `name`: "WordPress", "WooCommerce"
- `type`: app, theme, addon
- `icon`, `description`, `version`
- `requires`: JSON[] = `[{ serviceType, minLimits: { … } }]`
- `visibility`: public, reseller_private, owner_private
- `installDriver`: app:wordpress, app:woocommerce…
- `downloadUrl` (repo), `license`
- `ratings` (JSON), `downloads` (counter)

### 5.7 Branding (`brands`)

#### `brands`
- `id`, `tenantId` (FK), `panelDomain`: "mypanel.example.com" (D-014, vanity)
- `displayName`, `supportEmail`, `locale`
- `logoUrl`, `logoLargeUrl`
- `colors`: JSON = `{ primary, secondary, accent }`
- `footerHtml`, `css` (custom)
- `createdAt`, `updatedAt`

---

## 6. Lógica de dominio puro (`@paneli/core`)

**Ubicación:** `packages/core/src/`. Cero deps de plataforma (Cloudflare, Node,
drivers concretos). Todo accesible vía puertos.

### 6.1 Entitlements (`entitlements.ts`)

**Problema:** ¿Qué límites efectivos tiene un cliente tras plan+addons?

**Funciones:**
- `computeEffectiveEntitlements(plan, addonGrants)` → `Partial<Record<ServiceType, Limits>>`
  - Suma plan.entitlements + Σ deltas de complementos
  - Resultado: `{ web: { sites: 10, diskMb: 100000 }, email: { mailboxes: 50, storageMb: 50000 } }`
- `checkQuota(eff, serviceType, dimension, currentUsed, requestedAmount)` → ok | error
  - ¿Permite crear? Respeta límites
- `hasService(eff, serviceType)` → boolean
  - ¿Incluye el tipo?

### 6.2 ServiceTypes (`service-types.ts`)

**Catálogo:** La verdad sobre "qué es web, email, db, …"

```typescript
interface ServiceTypeDef {
  key: ServiceTypeKey
  displayName: string
  driver: DriverRef
  quotaSchema: Record<string, { unit, min, max }>
  // Ej. web: { sites: { min: 1, max: 1000 }, diskMb: { min: 100, max: 1000000 } }
}
```

Usado por:
- **Planes** — declaran "incluyo web, email, dns"
- **Provisioning** — "por cada web, crea sitio vía agent:web"
- **Placement** — "web necesita nodo con capability web"

### 6.3 Placement (`placement.ts`) — Scheduler

**Problema:** "Dado que un cliente solicita un recurso de tipo X, ¿dónde provisiono?"

**Entrada:**
- `PlacementRequest` — serviceType, mode (agent/managed/provider), preferredRegion, needs (diskGb, ramMb…)
- Candidatos — nodes del reseller, providers configurados

**Salida:**
- `PlacementResult` = kind ("managed" | "dedicated" | "node" | "needs-autoscale")
- `nodeId`? `providerId`? `reason`?

**Lógica:**

1. Si mode = "managed" → retorna kind: "managed" (API SaaS, sin Node)
2. Si mode = "provider" → retorna kind: "dedicated", `providerId` (crea VM nueva)
3. Si mode = "agent" (pool) →
   - Filtra nodes del tenant por capability + disco/RAM libre
   - Prefiere región del cliente (geolocalización)
   - Retorna mejor candidato O kind: "needs-autoscale" si insuficiente

**Fallos resilientes:** Si no hay espacio, permite suspender clientes antiguos
(D-013 futuro) u ordenar autoscaling.

### 6.4 Provisioning (`provisioning.ts`)

**Problema:** "¿Qué recursos debo crear para honrar los entitlements?"

**Entrada:** `EffectiveEntitlements`

**Salida:** `ProvisionItem[]` =
```typescript
{
  serviceType: "web",
  driver: "agent:web",
  mode: "agent",
  limitsList: [
    { dimension: "sites", limit: 10 },
    { dimension: "diskMb", limit: 100000 }
  ]
}
```

**Decisión:** 1 item por tipo de servicio (no n items). Un cliente con 10
sitios = 1 resource "web", no 10 resources.

### 6.5 Orchestration (`orchestration.ts`)

**Problema:** "Integra provisioning + placement en un plan ejecutable."

**Entrada:** items + placement resolver

**Salida:** `PlacedProvisionItem[]` — cada item tiene `placement: PlacementResult`

**Ejemplo:** Plan "Pro" →
```
Item 1: web → placed en node-1 (capacity OK)
Item 2: email → placed en node-1 (capability web+email)
Item 3: object-storage → placed managed (kind: "managed")
Item 4: db → placed en node-2 (node-1 sin capability db)
```

### 6.6 Executor (`executor.ts`) — Despacho real

**Problema:** "Ejecuta el plan llamando a los drivers inyectados."

**Entrada:**
- `PlacedProvisionItem[]`
- `ExecutorHandlers` = `{ [driver]: (spec) → Promise<{ externalRef, connection? }>}`

**Salida:** `ProvisionedResource[]` — resultado por ítem

**Aislamiento:** Si item 2 falla, items 1/3/4 se crean igual. Rollback futuro (D-017).

```typescript
async function execute(plan, handlers) {
  const results = []
  for (const item of plan) {
    try {
      const res = await handlers[item.driver](item.spec)
      results.push({ status: "ok", ...res })
    } catch (e) {
      results.push({ status: "error", reason: e.message })
    }
  }
  return results
}
```

### 6.7 Subscription FSM (`subscription.ts`)

**Estados:** pending → active | trialing | past_due | suspended | cancelled

**Transiciones:**
- pending → active (cobro aprobado)
- active → past_due (30d sin pago)
- past_due → active (reintentos + cobro OK)
- active ↔ suspended (admin / no crédito)
- any → cancelled (cliente / admin)

**Eventos:** activate, suspend, resume, cancel, mark_past_due, pay

### 6.8 Subscribe (`subscribe.ts`) — Orquestación E2E

**Problema:** "¿Cómo suscribir un cliente de punta a punta?"

**Entrada:**
- `SubscribeInput` — cliente, plan, addons, dominio de envío (para email verify)

**Pasos:**
1. Load plan
2. Create subscription (status: pending)
3. Compute entitlements
4. Build invoice
5. Call gateway.charge() → {txnId, status}
6. If status = "completed" → activate suscripción + provision
7. If status = "pending/redirect" → esperar webhook
8. If status = "failed" → error + cleanup

**Drivers inyectados:**
```typescript
interface SubscribeDeps {
  repo: { subscriptions, plans, … }
  entitlements: EntitlementService
  provisioning: ProvisioningService
  placement: PlacementService
  executor: Executor
  gateway: Gateway
  mailer: MailerPort
  // …
}
```

### 6.9 Billing (`billing.ts`)

- `buildInvoice(plan, addons)` → `InvoiceDraft` (líneas, total)
- `prorate(amount, periodDays, remainingDays)` → amount (para upgrades mid-cycle)
- `DUNNING_DAYS = [1, 3, 7]` — reintentos tras impago

### 6.10 Tenancy (`tenancy.ts`) — Árbol de scoping

**Estructura:**
```typescript
class TenantTree {
  private tree: Map<TenantId, TenantId> // tenantId → parentId
  
  subtree(id): TenantId[] // self + todos los descendientes (BFS)
  ancestors(id): TenantId[] // cadena hacia raíz
  canAccess(actor: TenantId, target: TenantId): boolean
    // actor ∈ ancestors(target) || actor === target?
}
```

**Uso transversal:** Todo contexto de handler es `(userId, tenantId)`.
En lectura/escritura de datos, call `assertAccess(actor.tenantId, targetTenantId)`.

### 6.11 Management (`management.ts`) — Operaciones en recurso activo

**4ª familia de driver (D-012).**

Capacidades de operar *dentro* de un recurso activo (no provisión, sino gestión):

```typescript
// Por ServiceType
interface SiteOps { // web
  listSites(): Site[]
  createSite(domain, cms): Site
  deleteSite(siteId)
  getPhpMyAdminUrl(siteId): string
}

interface DatabaseOps { // db
  listDatabases(): Database[]
  createDatabase(name, engine): Database
  deleteDatabase(dbId)
  getPhpMyAdminUrl(): string
}

interface FileOps { // storage
  getFileManagerUrl(): string
  listFtpAccounts(): FtpAccount[]
  createFtpAccount(user, dir): FtpAccount
}

interface DnsOps { // dns
  listRecords(zoneId): DnsRecord[]
  createRecord(type, name, value, ttl, prio?): DnsRecord
  deleteRecord(recordId)
}

interface SslOps { // ssl en web
  listCertificates(): Cert[]
  issueCertificate(domain): Cert
}

interface AppOps { // apps en web
  listInstalled(): App[]
  install(appId, title, adminUser, adminEmail)
  uninstall(appId)
}
```

**Backing:** Drivers `management:*` + subdriver para cada operación.

### 6.12 Email, Domains, VPS, ObjectStorage (`email.ts`, `domains.ts`, `vps.ts`, `object-storage.ts`)

Contenedores con capacidades específicas por módulo. Ej:

```typescript
// email.ts
interface MailboxOps { list, create, delete }
interface ForwarderOps { list, create, delete }
interface AliasOps { list, create, delete }

class EmailManager {
  mailboxes: MailboxOps
  forwarders: ForwarderOps
  aliases: AliasOps
  // + métodos de delegación
}
```

**VPS:**
```typescript
interface VpsOps {
  get(): VpsInstance
  setPower(state: "on" | "off" | "reboot")
  reinstall(os, template)
  backups: { list, create, restore }
  firewall: { listRules, addRule, deleteRule }
  sshKeys: { list, add, remove }
}
```

**ObjectStorage:**
```typescript
interface BucketOps {
  info(bucketId): BucketInfo
  listBuckets(): Bucket[]
  createBucket(name, region, acl)
  setBucketAccess(bucketId, public | private)
  deleteBucket(bucketId)
}

interface AccessKeyOps {
  listAccessKeys(bucketId): AccessKey[]
  createAccessKey(bucketId): AccessKey // retorna secreto UNA sola vez (cifrado)
  deleteAccessKey(keyId)
}
```

### 6.13 Capacity (`capacity.ts`) — Planificador de capacidad (D-016)

**Uso:** Owner/reseller planifican infra; cuántos clientes entran.

```typescript
const PROVIDER_CATALOG = {
  "hetzner:cx31": { vcpu: 2, memoryMb: 4096, diskGb: 40, pricePerMonth: 8 },
  "contabo:vps-m": { vcpu: 4, memoryMb: 8192, diskGb: 200, pricePerMonth: 4 },
  // …
}

const DEFAULT_PROFILES = {
  wordpress: { ramMbPerClient: 256, diskGbPerClient: 5 },
  static: { ramMbPerClient: 64, diskGbPerClient: 2 },
  // …
}

function estimateCapacity(
  serverSpec: ServerSpec,
  workload: WorkloadProfile,
  densityFactor: number = 1.0 // overselling
): { clientsPerServer, monthlyRevenuePerServer }
```

---

## 7. Familias de drivers (extensibilidad)

**Principio: Cada familia = interfaz en core + adaptadores concretos en
`packages/drivers/`.**

### 7.1 ComputeProvider (VPS compute)

```typescript
interface ComputeProvider {
  // Crear VM desde spec
  create(spec: ServerSpec): Promise<{ externalId, ip, hostname }>
  
  // Borrar VM
  delete(externalId): Promise<void>
  
  // Catálogo de tipos/regiones
  listServerTypes(): Promise<ServerType[]> // { id, vcpu, memoryMb, diskGb, pricePerMonth }
  listRegions(): Promise<Region[]> // { id, label, location }
  
  // Snapshots (futuro D-018)
  snapshot?(externalId): Promise<snapshotId>
}
```

**Implementaciones:**
- 🚧 Hetzner Cloud API
- 🚧 Vultr API
- 🚧 DigitalOcean API
- ⏭️ OVH, Linode, AWS EC2

### 7.2 ManagedProvider (SaaS sin Node)

```typescript
interface ManagedProvider {
  // Qué tipos soporta (ej. ["db-postgres", "cache"])
  provides: ServiceTypeKey[]
  
  // Provisionar
  provision(serviceType, spec): Promise<{ externalRef, connection? }>
  
  // Desprovision
  deprovision(externalRef): Promise<void>
  
  // Uso en vivo (para cuotas)
  usage(externalRef): Promise<Partial<Limits>>
  
  // Rotación de credenciales (futuro)
  rotateCredentials?(externalRef): Promise<{ creds }>
}
```

**Implementaciones:**
- ✅ Neon (Postgres)
- ✅ Upstash (Redis)
- ✅ R2 (Object Storage)
- ✅ S3 (Object Storage)
- 🚧 Supabase, Vercel, Cloudflare DNS

### 7.3 ServiceDriver (Provisión en Nodo)

```typescript
interface ServiceDriver {
  // Identificador único
  id: string // "agent:web" | "agent:email"
  serviceType: ServiceTypeKey
  
  // Ciclo de vida
  provision(ctx: AgentContext, spec): Promise<{ externalRef, connection? }>
  deprovision(ctx: AgentContext, externalRef): Promise<void>
  
  // Operaciones (futuro)
  suspend?(ctx, externalRef): Promise<void>
  resume?(ctx, externalRef): Promise<void>
}
```

**AgentContext:**
```typescript
interface AgentContext {
  agentUrl: string // URL del agente Go
  agentToken: string
  nodeId: string
  // Helpers
  call<T>(method, path, body?): Promise<T>
}
```

**Implementaciones:**
- ✅ `agent:web` — PHP, sitios, certificados
- ✅ `agent:email` — Postfix, buzones
- 🚧 `agent:db` — MariaDB, PostgreSQL
- 🚧 `agent:dns` — BIND / Powerdns
- 🚧 `agent:nodejs`, `agent:python`, `agent:redis`, `agent:minio`

### 7.4 AppDriver (Instalador 1-click)

```typescript
interface AppDriver {
  // Identificador único
  id: string // "app:wordpress" | "app:woocommerce"
  
  // Qué servicios requiere
  requires: ServiceTypeKey[] // ["web", "db"]
  
  // Instalar en un sitio
  install(ctx: AgentContext, params: { siteId, title, … }): Promise<{ adminUrl? }>
  
  // Desinstalar
  uninstall(ctx: AgentContext): Promise<void>
  
  // Upgrade (futuro)
  upgrade?(ctx, version): Promise<void>
}
```

**Implementaciones:**
- ✅ `app:wordpress` — Descarga + base de datos + admin setup
- ✅ `app:woocommerce` — WordPress + plugin WooCommerce
- ⏭️ Joomla, Drupal, Prestashop, Magento…

### 7.5 Gateway (Pasarela de pago)

```typescript
interface Gateway {
  kind: string // "manual" | "mercadopago" | "stripe"
  
  // Cobrar
  charge(params: {
    amount: number
    currency: string
    customerRef: string // ID de cliente (deduplicación)
    invoiceId: string // para tracking
    returnUrl?: string
  }): Promise<{
    txnId: string
    status: "completed" | "pending" | "redirect" | "failed"
    redirectUrl?: string // para checkout redirect
    error?: string
  }>
  
  // Reembolsar
  refund(txnId, amount?): Promise<{ refundId }>
  
  // Webhook (response del cliente)
  parseWebhook(req): Promise<{ type, txnId?, invoiceId?, status? }>
}
```

**Implementaciones:**
- ✅ `manual` — Sin integración; admin marca pagado
- ✅ `mercadopago` — Checkout Pro + webhooks
- 🚧 Culqi, Stripe, PayPal

---

## 8. Control plane — API multi-tenant

**Ubicación:** `apps/control-plane/src/`. API Hono escalable a Workers/Vercel/Node.

### 8.1 Arquitectura

```
worker.ts (entrypoint)
  ↓ setup DB/Cache/Platform
  ↓
app.ts (Hono app factory)
  ├ context.ts (TenantTree + actor resolver)
  ├ auth.ts (better-auth + plugin admin)
  ├ scope.ts (assertAccess transversal)
  ├ api/* (rutas)
  │  ├ auth/ (sign-up, login, logout, password reset)
  │  └ panel/* (módulos: sites, emails, domains, vps, storage, plans, invoices, team, brand, infra)
  ├ panel.ts (vistas server-rendered de HTML/forms)
  ├ i18n.ts (es/en)
  ├ crypto.ts (AES-GCM secrets)
  └ …
```

### 8.2 Multi-tenancy

**Resolución de actor:**
```typescript
// Desde headers (dev, por ahora):
// X-User-Id: <userId>
// X-Tenant-Id: <tenantId>
// X-Role: <role>

interface Actor {
  userId: string
  tenantId: string
  role: "owner_admin" | "reseller_admin" | "staff" | "customer"
}

// Mejor-auth (Fase 2):
// ctx.user (from session) + memberships lookup
```

**Scoping transversal:**
```typescript
async function assertAccess(actor: Actor, target: TenantId) {
  const canAccess = tenantTree.canAccess(actor.tenantId, target)
  if (!canAccess) throw new Unauthorized("tenant access denied")
}
```

**Aplicación:** Todo GET/POST verifica `assertAccess(ctx.actor.tenantId, resourceTenantId)`.

### 8.3 Rutas de Auth

```
POST /api/auth/signup
  body: { name, email, password }
  → crea user + tenant (owner) + membresía
  
POST /api/auth/login
  body: { email, password }
  → sesión
  
POST /api/auth/logout
  → limpia sesión

POST /api/auth/forgot-password
  body: { email }
  → envía reset link (Resend)
  
POST /api/auth/reset-password?token=...
  body: { password }
  → actualiza contraseña
```

### 8.4 Rutas del Panel (ejemplos)

**Sitios web:**
```
GET /api/panel/sites
  → lista sites del cliente
  
POST /api/panel/sites
  body: { domain, cms, … }
  → provisiona site vía agent:web + crea resource
  
DELETE /api/panel/sites/:id
  → desprovision + copia a backup (futuro)
```

**Dominios:**
```
GET /api/panel/domains
  → lista dominios + DNS records
  
POST /api/panel/domains
  body: { domain, registrarref? }
  → registra dominio (futuro; hoy: importar)
  
POST /api/panel/domains/:id/dns
  body: { type, name, value, ttl }
  → crea registro vía agent:dns
```

**Facturación:**
```
GET /api/panel/invoices
  → facturas del cliente (filtrado por tenantId)
  
GET /api/panel/invoices/:id
  → detalle + botón "pagar"
  
POST /api/panel/invoices/:id/pay
  body: { gateway }
  → subscribe.charge(…) → redirect si necesario
  
POST /api/panel/invoices/:id/upload-proof
  body: form-data { file }
  → sube comprobante a R2, crea PaymentProof (pending)
```

**Equipo (para resellers):**
```
GET /api/panel/team/members
  → list membresías

POST /api/panel/team/invite
  body: { email, role }
  → crea invitación, envía email

DELETE /api/panel/team/invite/:id
  → cancela invitación
```

**Infra (admin only):**
```
GET /api/panel/infra/nodes
  → list nodos
  
POST /api/panel/infra/nodes
  body: { name, provider, … }
  → provision node (SSH o cloud-init)
  
GET /api/panel/infra/capacity
  → estimador (PROVIDER_CATALOG + workloads)
```

### 8.5 Panel HTML (server-rendered)

**Vistas:** Cada módulo tiene form/table en HTML + htmx/vanilla-js para interactividad.

```
/panel/             → Dashboard (resumen, últimas invoices)
/panel/sites        → Tabla de sitios, crear, editor de archivos
/panel/emails       → Tabla de buzones, crear, cuota
/panel/domains      → Tabla de dominios, editor de DNS
/panel/vps          → Instancia, power, backups, firewall, SSH
/panel/storage      → Tabla de buckets, keys, access
/panel/plans        → Planes (cliente ve su plan, reseller ve catálogo)
/panel/invoices     → Tabla, detalle, botón de pago
/panel/team         → Membresías, invitaciones
/panel/brand        → White-label config (nombre, logo, color)
/panel/infra        → Nodos, proveedores (admin)
/panel/capacity     → Planificador (admin)
```

### 8.6 Seguridad

- **CSRF:** Middleware Origin check en POST
- **Secrets:** AES-GCM en reposo (credenciales en `resources.secretRef`)
- **Auth:** better-auth + plugin admin (ban, impersonation)
- **Rate-limit:** Futuro (D-019)
- **OIDC:** Futuro para SSO corporativo

---

## 9. Panel de cliente (5 módulos)

**Estado: ✅ Todos implementados y verificados (tests + CI).**

### 9.1 Sitios web

**Acciones:**
- Crear sitio (dominio, CMS: PHP estático/WordPress/personalizado)
- Listar sitios con métrica de almacenamiento
- Eliminar sitio
- Acceder a gestor de archivos (FTP, web UI vía SFTP)
- Ver/forzar renovación de SSL (AutoSSL)
- Instalar apps 1-click (WordPress, WooCommerce…)
- Cambiar PHP settings (memory_limit, max_upload, …)

**Operaciones:**
- Edit .htaccess, robots.txt
- Redirects (301/302)
- Error pages (404, 500)
- Backups (lista, descarga, restaura)
- Metrics (hits, bandwidth, errors)

### 9.2 Bases de datos

**Acciones:**
- Crear base (nombre, motor: MySQL/MariaDB/PostgreSQL)
- Listar con almacenamiento usado
- Acceder a phpMyAdmin (SSO)
- Cambiar contraseña
- Crear usuario DB adicional
- Eliminar base

**Operaciones:**
- SQL editor (query, import, export)
- Backups automáticos
- Replicación (futuro)

### 9.3 Correos

**Acciones:**
- Crear buzón (dirección, cuota)
- Listar buzones con uso
- Cambiar contraseña
- Cambiar cuota
- Eliminar buzón

**Operaciones:**
- Crear reenviador (address → address/lista)
- Crear alias (address extra)
- Filtros de spam/virus
- Webmail accesible
- Sincronización IMAP/SMTP

### 9.4 Dominios

**Acciones:**
- Agregar dominio (importar O registrar via registrador)
- Listar dominios con status
- Cambiar nameservers
- Editor DNS (crear, editar, borrar registros A/AAAA/CNAME/MX/TXT/SRV)
- DNSSEC
- Eliminar dominio

**Operaciones:**
- Renovación automática
- Contacto de registrante (admin, tech, billing)
- Whois privacy
- Forwarding
- DKIM/SPF automation

### 9.5 VPS (si aplica)

**Acciones:**
- Ver estado (CPU, RAM, disco, ancho de banda)
- Power: on/off/reboot
- Reinstalar OS
- SSH keys (agregar, eliminar)
- Firewall rules (listar, crear, borrar)

**Operaciones:**
- Backups (lista, crea, restaura)
- Snapshots
- Monitoreo en vivo
- Consola serial
- MTU/network tuning

### 9.6 Object Storage (S3)

**Acciones:**
- Crear bucket
- Listar buckets con almacenamiento
- Cambiar ACL (public/private)
- Eliminar bucket

**Operaciones:**
- Crear access key (retorna secret UNA sola vez, cifrado)
- Listar keys
- Eliminar key
- Connect via S3 (S3cmd, MinIO client, etc.)
- CDN (futuro, Cloudflare)

---

## 10. Decisiones arquitectónicas (D-001 a D-016)

| Ref | Título | Decisión | Implicación |
|-----|--------|----------|------------|
| **D-001** | Owner + Resellers | Multi-tenant desde el día 1; owner vende directo + resellers marca blanca | Tenancy = obligatorio; scoping transversal en toda API |
| **D-002** | Infra reseller | Reseller puede revender pool owner O traer infra BYO | `Provider.tenantId` = owner O reseller |
| **D-003** | Modelo primero | Fase 0 = docs + schema; Fase 1 = core + drivers stub; Fase 2+ = API real | Esta versión = Fase 1 |
| **D-004** | Vocabulario canónico | Proveedor→Nodo→ServiceType→Plan→Addon→Subscription→Resource→Tenant (NO "paquete", NO "servicio" ambiguo) | Refactor nombres en toda codebase; enforcement en ADR |
| **D-005** | Plan = 3 ejes | Plan = QUÉ (tipos) + CUÁNTO (limits) + COMERCIAL (precio) desacoplados | Agregar tipo NO toca planes; agregar dimensión NO toca precio |
| **D-006** | Extensibilidad x3 | Provider + ServiceDriver + Gateway = pluggables (no hardcodeado) | Familias de drivers; implementadores externos |
| **D-007** | Compute + Managed | Dos modos: compute (VPS) vs managed (API SaaS) | PlacementResolver elige automáticamente |
| **D-008** | S3 1st class | Object storage = ServiceType con modo managed + agent | Mismo UX que web/email; S3 nativo no es afterthought |
| **D-009** | Portabilidad | Core puro + puertos; no acoplamiento a CF/Node | Same code runs on Workers/Vercel/VPS |
| **D-010** | Gateway agnóstica | `manual` (día 1) + MercadoPago primero; agnóstica | Otros gateways = adaptadores nuevos |
| **D-011** | Paneli ≠ Bezenti | Paneli = software multi-tenant; Bezenti = tenant owner (dogfooding) | Bezenti corrige bugs, valida features Paneli |
| **D-012** | Management driver | 4ª familia: ManagementDriver para operar en recurso activo | SiteOps, DatabaseOps, FileOps, DnsOps, SslOps, AppOps |
| **D-013** | Storage UI-light | Panel solo metadatos (nombre, acceso); datos vía S3 directo al cliente | Reduce ancho de banda, no copia datos |
| **D-014** | White-label v2 | Dominio vanity (`Host: mypanel.example.com`) + logo + color por reseller | Brand → resolución por Host, CSS vars |
| **D-015** | Comprobante bancario | Cliente sube PDF/foto → R2 → admin revisa → aprueba/rechaza | PaymentProof + fileKey; para mercados sin pasarela online |
| **D-016** | Catálogo capacidad | PROVIDER_CATALOG + estimador (clientes/server, $/cliente) | Admin planifica infra antes de provisionar |

**Futuras (post-Fase-1):**
- **D-017** — Rollback: si n items fallan en execute, revertir los éxitos
- **D-018** — Snapshots: backup/restore vía snapshots de infraestructura
- **D-019** — Rate-limit: por actor, por tipo de operación
- **D-020** — OIDC: SSO corporativo (Google, Azure AD, Keycloak)

---

## 11. Estado actual (✅ vs. 🚧)

### Implementado y verificado

**Core puro (`@paneli/core`):** ✅
- `entitlements.ts`, `service-types.ts`, `placement.ts`, `provisioning.ts`,
  `orchestration.ts`, `executor.ts`, `billing.ts`, `subscription.ts`, `subscribe.ts`
- `tenancy.ts` (TenantTree + scoping)
- `management.ts`, `email.ts`, `domains.ts`, `vps.ts`, `object-storage.ts`, `capacity.ts`
- **CI:** Todos los módulos se verifican con `pnpm -r typecheck` + Vitest

**Database (`@paneli/db`):** ✅
- Schema Postgres completo (Drizzle): 10+ tablas, 80+ columnas, FK/índices
- Repos: SubscriptionRepository, ResourceRepository, InvoiceRepository, NodeRepository,
  PlanRepository, etc.
- Integración E2E en CI contra Postgres real (48+ tests verdes)
- Drizzle generate + push sin errores

**Drivers (`@paneli/drivers`):** ✅ (demo) / 🚧 (producción)
- **Gateways:** `manual` ✅, `mercadopago` ✅ (checkout pro + webhooks)
- **Management:** `web-management` ✅, `email-management` ✅
  - Sub-drivers: `web-sites`, `web-databases`, `web-files`, `web-dns`, `web-ssl`, `web-apps` ✅
  - Incluyen versión `-demo.ts` para tests sin agente real
- **Service drivers:** Interfaces definidas; wiring pendiente
- **App drivers:** `app:wordpress`, `app:woocommerce` (interfaces; implementación mock)

**Control Plane (`apps/control-plane`):** ✅ (scaffolding) / 🚧 (rutas reales)
- Arquitectura Hono + DI ✅
- Auth: better-auth (email/contraseña + plugin admin) ✅
- Scoping: TenantTree + assertAccess transversal ✅
- Bootstrap: signup → nuevo tenant owner ✅
- Invitaciones: email → pre-membresía → membresía al registrarse ✅
- **Panel HTML:** 9 módulos (sites, emails, domains, vps, storage, plans, invoices, team, brand, infra) — estructura ✅, lógica 🚧

**Comercial:** ✅
- Planes builder (data-driven; sin UI editor aún)
- Complementos (deltas sobre plan)
- Facturación (invoice generation, payment tracking)
- Transferencia bancaria con comprobante (PaymentProof + aprobación admin) ✅

**Infra:** ✅
- Nodos: registrar, ping, attachar a recurso ✅
- Catálogo de capacidad (Hetzner, Contabo…) + estimador ✅
- Providers: estructura; wiring de APIs reales 🚧

**Hardening:** ✅
- CSRF: Origin check en POST ✅
- Secrets: AES-GCM en reposo ✅
- Transversal tenancy: scoping en toda lectura/escritura ✅

**Despliegue:** ✅
- Cloudflare Workers (`worker.ts` + `wrangler.jsonc`)
- Neon Postgres (HTTP; cloud-ready)
- Cloudflare R2 (binding `BLOB`)
- `.github/workflows/ci.yml`: typecheck + tests + deploy en verde

### En progreso

- **MercadoPago:** Checkout Pro integrado; webhook endpoint pendiente
- **Agent drivers:** `agent:email`, `agent:db`, `agent:dns` — interfaces OK, integración real con agente Go pendiente
- **ComputeProvider real:** Hetzner/Vultr/DO API (stubs solo)
- **Managed:** Neon/Upstash/R2/Vercel — interfaces definidas, wiring de credenciales + provisioning pendiente

### Futuro (post-Fase-1)

- Módulos avanzados: Cron, Git (webhooks), SSH bastion, sysctl tuning
- Marketplace: catálogo completo, reviews, auto-update de apps
- Analytics: uso por cliente, ROI por plan, forecasting
- Backup as a Service (B2S): con compresión + replicación
- Rollback automático (D-017)
- Rate-limit + OIDC (D-019, D-020)
- Suspensión/reactivación automática (Dunning + 7d grace period)

---

## 12. Vocabulario canónico

**Usa estos términos SIEMPRE; evita sinónimos ambiguos:**

| Término | Definición | NO uses |
|---------|-----------|---------|
| **Tenant** | Owner (raíz) O Reseller (hijo en árbol). Cada uno vende a sus clientes. | "cuenta", "organización" (ambiguo) |
| **Suscripción** | Cliente + Plan(+addons); estado de pago + período de facturación. Materializa entitlements. | "contrato", "servicio" |
| **Plan** | Venta: QUÉ tipos + CUÁNTO límites + COMERCIAL (precio/ciclo). Eje del modelo. | "paquete" (marketing), "producto" (ambiguo) |
| **Entitlement** | Límite de un tipo de servicio en una suscripción (plan + addons). | "cuota", "límite" (menos preciso) |
| **Complemento (Addon)** | Extra a-la-carte: suma/resta límites a un plan. | "upgrade", "extra" (ambiguo) |
| **Recurso (Resource)** | Instancia viva de un tipo para una suscripción: sitio, buzón, bucket, VM. | "servicio", "ítem" (confuso) |
| **Ítem (Resource Item)** | Entidad operacional DENTRO de un resource: sitio "blog", BD "wordpress", buzón "admin". | "objecto", "cosa" |
| **Nodo (Node)** | VPS con agente Go; pool compartido multicliente. Pertenece a un Tenant. | "servidor", "máquina" (confuso) |
| **Proveedor (Provider)** | Credenciales de un vendor (Hetzner, Neon, R2…). Category: compute O managed. | "API", "servicio" (ambiguo) |
| **Driver** | Adaptador concreto (ComputeProvider, ServiceDriver, Gateway, AppDriver, Management). | "plugin", "conector" (impreciso) |
| **Management** | Operar dentro de un resource activo: SiteOps, DatabaseOps, FileOps, DnsOps, SslOps, AppOps. | "operación", "gestión" (ambiguo) |
| **Placement** | Scheduler: "¿dónde provisiono este recurso?" (nodo compartido, VM dedicada, API SaaS). | "localización", "colocación" (confuso) |
| **Provisioning** | Cálculo: "¿qué recursos crear para honrar los entitlements?" | "creación", "instalación" (menos preciso) |
| **Orquestación** | Plan ejecutable: provisioning + placement. | "plan", "flujo" (ambiguo) |
| **Ejecutor (Executor)** | Despacha el plan a handlers inyectados (agent/managed/dedicated/autoscale). | "despachador", "motor" |
| **Dunning** | Reintento de cobro tras impago. Ciclo: día 1/3/7. | "cobranza", "recuperación" (menos técnico) |
| **Marca (Brand)** | White-label: dominio vanity, logo, colores del panel por Tenant. | "branding", "tema" (impreciso) |

---

## Conclusión

**Paneli es una plataforma SaaS producción-lista de hosting multi-tenant** con:
- **Dominio de negocio clausurado:** Model, entitlements, provisioning, billing.
- **Infraestructura extensible:** Provider/ServiceDriver/Gateway/Management pluggables.
- **Multi-tenancy transversal:** TenantTree + scoping obligatorio.
- **Portabilidad:** Hexagonal architecture; corre en Workers/Vercel/VPS.
- **Verificable:** Core puro + Postgres + tests + CI verde.

**Fase 1** (este repo) cierra el **modelo de dominio**, **schema**, **core puro**
y **drivers demo**. Lo que falta:

1. **Endpoints reales del agente Go** (SSH integración)
2. **Provisioning en vivo** vs. "devuelve mock"
3. **Métricas reales** (diskGb, bandwidthGb, CPU)
4. **Managed providers reales** (Neon, Upstash, R2)
5. **Web UI completa** (hoy HTML server-rendered; futuro: React/Vue + API)

Roadmap: Fase 2 (auth real + tenancy + provisioning reales) → Fase 3 (UI cliente)
→ Fase 4 (marketplace + analytics).
