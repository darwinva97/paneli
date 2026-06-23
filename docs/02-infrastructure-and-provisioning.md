# 02 — Infraestructura y provisioning

Define **qué podemos ofrecer y gestionar**, **de dónde sale la infra**, y **qué
tan dinámico** es aprovisionar.

## Modos de ejecución de un driver

Clave para soportar tanto VPS como servicios gestionados (Neon, Upstash, S3…):
un `ServiceType.driver` corre en uno de **dos modos**:

| Modo | Dónde corre | Necesita Node/agente | Ejemplos |
|---|---|---|---|
| **`agent`** | en un `Node` (VPS con el agente Go) | sí | web, email, db-en-MariaDB, dns |
| **`managed`** | vía API de un proveedor gestionado | **no** | object-storage (R2/S3), db-Postgres (Neon/Supabase), cache (Upstash), edge-deploy (Vercel) |

Consecuencia de modelo: **`Resource.nodeId` es opcional.** Un recurso gestionado
no vive en un Node; vive "en" un `Provider` gestionado (campo `providerId` +
`externalRef`). Mismo `Resource`, distinto driver.

## Catálogo de Tipos de Servicio

NGINX Unit es políglota (web/node/python/go); los gestionados se proveen por API.

| `key` | Qué ofrece | Modo | Driver(s) | Estado |
|---|---|---|---|---|
| `web` | Hosting PHP (sitios, WordPress…) | agent | `agent:web` (Unit+PHP+MariaDB) | ✅ Bezenti |
| `static` | Sitios estáticos | agent · managed | `agent:static` · `managed:cf-pages` | 🟢 |
| `nodejs` | Apps Node | agent · managed | `agent:nodejs` (Unit) · `managed:vercel` | 🟡 |
| `python` | Apps Python/WSGI | agent | `agent:python` (Unit) | 🟡 |
| `email` | Buzones | agent | `agent:email` (Stalwart) | ✅ Bezenti |
| `db` | MySQL/MariaDB | agent | `agent:db` | ✅ MySQL |
| `db-postgres` | Postgres gestionado | agent · **managed** | `agent:pg` · `managed:neon` · `managed:supabase` | 🟢 |
| **`object-storage`** | **Almacenamiento S3** (buckets) | managed · agent | `managed:r2` · `managed:s3` · `managed:b2` · `agent:minio` | 🟢 |
| `cache` | Redis/KV | managed · agent | `managed:upstash` · `agent:redis` | 🟢 |
| `edge-deploy` | Deploy app a edge/serverless | managed | `managed:vercel` · `managed:cf-workers` | 🟢 |
| `dns` | Zonas DNS | agent · managed | `agent:dns` (PowerDNS) · `managed:cf-dns` | ✅ Bezenti |
| `vps` | VPS crudo o gestionado | dedicated (provider) | `provider:vps` | 🟢 Hetzner |
| `container` | Docker/OCI | agent | `agent:container` | 🔴 futuro |

**Object Storage** (lo que pediste, "a todo nivel"): es un Tipo de Servicio de
primera clase, **S3-compatible**, ofrecible en dos sabores con la MISMA interfaz:
gestionado (Cloudflare **R2**, AWS **S3**, Backblaze **B2**) o self-hosted
(**MinIO** sobre un Node). El cliente recibe: endpoint, bucket, access key/secret,
y cuota (GB / nº objetos / nº buckets). Sirve para uploads de apps, backups,
medios, data lakes.

**Cómo se define un Tipo de Servicio** (registro, no código hardcodeado):

```jsonc
{
  "key": "web",
  "displayName": "Hosting Web",
  "placement": "shared",
  "requiresCapability": "web",
  "quotaDimensions": [          // define el shape de los `limits` del entitlement
    { "key": "sites",       "label": "Sitios",          "unit": "count" },
    { "key": "diskMb",      "label": "Disco",           "unit": "MB" },
    { "key": "phpProcs",    "label": "Procesos PHP",    "unit": "count" },
    { "key": "bandwidthGb", "label": "Ancho de banda",  "unit": "GB/mes" }
  ],
  "driver": "agent:web"        // qué provisiona
}
```

Agregar un tipo nuevo = registrar esto + implementar su driver en
`packages/drivers`. Los planes lo pueden incluir de inmediato.

## Nodos con Capacidades

Un `Node` declara qué tipos de servicio hospeda (`NodeCapability`). Permite:

- **All-in-one** (un nodo con `web`+`email`+`db`+`dns`) — para empezar.
- **Especializado** (cluster de correo, cluster de BD) — como hosts reales, cuando
  escales.

El **Scheduler** nunca coloca un Resource en un Node que no tenga la capability.

## Proveedores (de dónde sale la infra)

Un `Provider` tiene una **categoría**: `compute` (da VPS → Nodes) o `managed`
(da servicios por API → Resources sin Node).

### Compute (VPS → Node)

| Mecanismo | Detalle |
|---|---|
| **Nativo** | API del proveedor: tipos/regiones/precio, crear/borrar VPS, snapshots, resize. Hoy **Hetzner**; añadir **Vultr** y **DigitalOcean** (regiones LatAm), luego Linode, Contabo, AWS Lightsail, Oracle (ARM gratis) |
| **Custom HTTP** | Plantilla JSON (create/delete + paths). Cualquier proveedor sin código. Ya en Bezenti |
| **BYO/SSH** | Registrar un VPS existente por IP + bootstrap. Ya en Bezenti |

### Managed (API → Resource, sin agente)

| Proveedor | Da Tipo(s) de Servicio |
|---|---|
| **Cloudflare** | R2 (object-storage), Workers/Pages (edge-deploy/static), KV, DNS |
| **AWS** | S3 (object-storage), Lightsail (vps) |
| **Backblaze** | B2 (object-storage) |
| **Neon** | Postgres gestionado (db-postgres) |
| **Supabase** | Postgres + Auth + Storage (db-postgres, object-storage) |
| **Upstash** | Redis/KV serverless (cache) |
| **Vercel** | Deploy de apps (edge-deploy/nodejs) |

Cada `Provider` pertenece a un `Tenant`: los del Owner forman el **pool/credenciales
mayoristas**; los de un Reseller son su **infra BYO** (decisión D-002). Un reseller
puede traer sus propias llaves de Neon/Upstash/S3, etc.

### Interfaces de adaptador (`packages/drivers/providers`)

```ts
// Compute: crea servidores donde corre el agente
interface ComputeProvider {
  create(spec): { externalId, ip }      // crea VPS
  delete(externalId): void
  listServerTypes() / listRegions()     // para la UI
  snapshot(externalId): snapshotId       // alimenta backups (opcional)
}

// Managed: crea/borra el recurso directamente por API (sin Node)
interface ManagedProvider {
  provision(serviceType, spec): { externalRef, connection }  // p.ej. bucket S3 → {endpoint, keys}
  deprovision(externalRef): void
  usage(externalRef): { ...métricas }    // GB, requests, etc.
  rotateCredentials(externalRef)?         // opcional
}
```

El **Scheduler** decide: si el `ServiceType` elegido es `managed`, salta el Node y
llama al `ManagedProvider`; si es `agent`, coloca en un Node como antes.

## Qué tan dinámico: provisioning de dos velocidades

```
Subscription activa
      │  por cada PlanEntitlement
      ▼
  ┌─────────────── Scheduler.place(entitlement, tenant) ───────────────┐
  │  filtra Nodes por: tenant (pool del owner o del reseller)          │
  │                    capability == serviceType                       │
  │                    región preferida (latencia)                     │
  │                    capacidad libre (committed < total)             │
  │  elige el mejor; si placement=shared y no hay → autoscaling        │
  └────────────────────────────────────────────────────────────────────┘
      │ shared → llama driver del ServiceType en el Node (segundos)
      │ dedicated → Provider.create() + bootstrap (minutos) → Node nuevo
      ▼
   Resource(active)
```

- **Compartido (segundos):** web/email/db/dns en un nodo del pool ya existente.
- **Dedicado (minutos):** `vps`/apps aisladas → crea VPS vía Provider API.

### Autoescalado del pool

Cuando la utilización del pool de un Tenant en una región supera un umbral
(p. ej. 80% de disco/RAM comprometidos), Paneli **crea automáticamente un Node
nuevo** del Provider más barato/cercano del Tenant y lo une al pool. Así
"auto-aprovisionas para luego ofrecer" sin intervención manual.

> Hoy en Bezenti la elección de nodo es **manual** (el admin la hace). El primer
> trabajo de infra es el **Scheduler** + autoescalado.

## Métricas y límites (ya existen, se generalizan)

- El agente ya manda heartbeat (CPU/RAM/disco por nodo; disco/MySQL/procesos por
  cliente). Se re-asocian a `Resource`/`Subscription` y se agregan por `Tenant`
  (ver doc 04, roll-up).
- Límites: quota de disco (`setquota`), PHP (memoria/procesos/upload via Unit),
  ancho de banda (a medir — falta). Los valores salen del `SubscriptionEntitlement`.

## Backups (nuevo, apoyado en proveedores)

Dos niveles, sobre la misma abstracción:
- **A nivel recurso:** dump de BD + tar de archivos + export de buzones → a
  `storage` (R2/S3). Programable.
- **A nivel nodo:** snapshot del Provider (cuando el adaptador lo soporte).

Restore = inverso. Es feature de doc 03/06, listada aquí porque depende de los
adaptadores de Provider y `storage`.
