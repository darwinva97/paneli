# 02 — Infraestructura y provisioning

Define **qué podemos ofrecer y gestionar**, **de dónde sale la infra**, y **qué
tan dinámico** es aprovisionar.

## Catálogo de Tipos de Servicio

NGINX Unit es políglota, así que el motor de cómputo ya cubre web/node/python/go.

| `key` | Qué ofrece | Placement | Driver | Estado |
|---|---|---|---|---|
| `web` | Hosting PHP (sitios, WordPress…) | shared | `agent:web` (Unit+PHP+MariaDB) | ✅ en Bezenti |
| `static` | Sitios estáticos | shared | `agent:static` (Unit share) | 🟢 trivial |
| `nodejs` | Apps Node | shared/dedicated | `agent:nodejs` (Unit external) | 🟡 Unit ya soporta |
| `python` | Apps Python/WSGI | shared/dedicated | `agent:python` | 🟡 Unit ya soporta |
| `email` | Buzones | shared | `agent:email` (Stalwart) | ✅ en Bezenti |
| `db` | MySQL/MariaDB, Postgres | shared | `agent:db` | ✅ MySQL; 🟡 PG |
| `dns` | Zonas DNS | shared | `agent:dns` (PowerDNS) | ✅ en Bezenti |
| `vps` | VPS crudo o gestionado | dedicated | `provider:vps` | 🟢 creas en Hetzner |
| `storage` | Almacenamiento objeto (S3/R2) | external | `driver:r2` | 🟢 ya usas R2 |
| `container` | Docker/OCI | dedicated | `agent:container` | 🔴 futuro |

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

Tres mecanismos, todos ya viables:

1. **Nativo** — adaptador con API del proveedor: listar tipos/regiones/precio,
   **crear/borrar VPS**, snapshots, resize. Hoy: **Hetzner**. Añadir:
   **Vultr** y **DigitalOcean** (regiones LatAm → menor latencia para Perú; APIs
   fáciles), luego Linode, Contabo, AWS Lightsail, Oracle Cloud (ARM gratis).
2. **Custom HTTP** — plantilla JSON (create/delete + paths de respuesta). Cubre
   *cualquier* proveedor sin código. Ya existe en Bezenti.
3. **BYO (manual/SSH)** — registrar un VPS existente por IP y correr bootstrap.
   Ya existe.

Cada `Provider` pertenece a un `Tenant`: los del Owner forman el **pool
mayorista**; los de un Reseller son su **infra BYO** (decisión D-002).

**Interfaz del adaptador de Provider** (`packages/drivers/providers`):
```
create(spec) → { externalId, ip }     // crea VPS, devuelve IP
delete(externalId)                     // destruye VPS
listServerTypes() / listRegions()      // para la UI de planes/nodos
snapshot(externalId) → snapshotId      // alimenta backups (opcional)
```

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
