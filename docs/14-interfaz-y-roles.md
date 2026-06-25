# 14 — Interfaz y roles (mapa del panel)

> Cómo se divide la interfaz de Paneli, qué ve y qué configura cada rol, y en qué
> estado está cada pieza. Acompaña al gráfico visual `docs/interfaz-roles.html`
> (ábrelo en el navegador). Fiel al código (`apps/control-plane/src/{app,panel}.ts`).

## Roles (solo 3)

| Rol | String | Quién es | Alcance |
|-----|--------|----------|---------|
| 👑 Owner | `owner_admin` | Dueño de la plataforma (la raíz del árbol). Vende directo y crea resellers. | **Todo** el árbol |
| 🏷️ Reseller | `reseller_admin` | Sub-tenant hijo con marca blanca. Mismas funciones que el owner. | **Su** sub-árbol |
| 👤 Cliente | `customer` | Usuario con rol limitado **dentro** de un tenant (no es un tenant propio). Solo opera. | El **tenant** donde lo invitaron |

**Idea central:** owner y reseller comparten la **misma** interfaz de administración;
lo único que cambia es el **alcance** (`TenantTree.subtree`). El owner se distingue
solo por ser la raíz. El cliente no ve nada de administración.

**La frontera de aislamiento es el _tenant_** (no el usuario):
- `inviteReseller` → crea un **tenant hijo** (`kind:"reseller"`, parentId = tú) +
  invitación `reseller_admin`. Compartimento aislado con su propia marca.
- `inviteCustomer` → **no** crea tenant: añade a la persona como **miembro
  `customer` de tu tenant**. Hoy, varios clientes de un mismo tenant comparten
  alcance. Para aislar cada cliente, ver `DP-AISLAMIENTO` abajo.

## Jerarquía de tenants

```mermaid
graph TD
  O["👑 Owner · owner_admin<br/>alcance = TODO el árbol"]
  R1["🏷️ Reseller · reseller_admin<br/>alcance = su sub-árbol"]
  R2["🏷️ Reseller · reseller_admin"]
  C1["👤 Cliente · customer"]
  C2["👤 Cliente · customer"]
  C3["👤 Cliente · customer"]
  O --> R1
  O --> R2
  O --> C1
  R1 --> C2
  R1 --> C3
  classDef owner fill:#7c3aed,color:#fff,stroke:#6d28d9;
  classDef res fill:#0891b2,color:#fff,stroke:#0e7490;
  classDef cust fill:#16a34a,color:#fff,stroke:#15803d;
  class O owner; class R1,R2 res; class C1,C2,C3 cust;
```

## La interfaz se divide en dos zonas

```mermaid
graph LR
  subgraph OPS["🧩 Operación — los 3 roles"]
    H["🏠 Inicio"]
    S["🌐 Sitios web"]
    E["✉️ Emails"]
    D["🔗 Dominios"]
    V["🖥️ VPS"]
    ST["🪣 Object Storage"]
  end
  subgraph ADM["⚙️ Administración — solo owner + reseller (protegido en servidor)"]
    T["👥 Equipo · invitar reseller/cliente"]
    P["📦 Planes"]
    F["🧾 Facturas"]
    B["🎨 Marca (white-label)"]
    N["🗄️ Infra / Nodos"]
  end
```

La **Zona de operación** la ven los tres roles (cada quien sobre su alcance). La
**Zona de administración** está protegida en el servidor: cada ruta hace
`if (!adminOnly(actor.role)) return c.redirect("/panel")` — no es solo ocultar el
enlace del menú (`adminOnly = owner_admin || reseller_admin`).

## Matriz — quién ve qué

| Módulo / sección | Ruta | 👑 Owner | 🏷️ Reseller | 👤 Cliente |
|---|---|:--:|:--:|:--:|
| Inicio | `/panel` | ✅ | ✅ | ✅ |
| Sitios web | `/panel/sites` | ✅ | ✅ | ✅ |
| Emails | `/panel/emails` | ✅ | ✅ | ✅ |
| Dominios | `/panel/domains` | ✅ | ✅ | ✅ |
| VPS | `/panel/vps` | ✅ | ✅ | ✅ |
| Object Storage | `/panel/storage` | ✅ | ✅ | ✅ |
| **Equipo / invitar reseller** | `/panel/team` | ✅ | ✅ | — |
| **Planes** | `/panel/plans` | ✅ | ✅ | — |
| **Facturas** | `/panel/invoices` | ✅ | ✅ | — |
| **Marca / white-label** | `/panel/brand` | ✅ | ✅ | — |
| **Infraestructura / Nodos** | `/panel/infra` | ✅ | ✅ ⚠️ | — |

⚠️ **Infra:** hoy el reseller también puede registrar Nodos (regla única
`adminOnly`). Si la infraestructura física debe ser exclusiva del owner (y el
reseller solo revender su capacidad), es un cambio de una línea — ver decisión
abierta abajo.

## Qué configura cada rol

- **👑 Owner** — crea resellers y clientes · define planes/precios · cobra facturas ·
  marca global · registra y atacha Nodos reales · opera sus propios recursos.
- **🏷️ Reseller** — crea **sus** clientes (y sub-resellers) · sus planes/precios ·
  cobra a sus clientes · su marca blanca (la heredan sus clientes) · Nodos⚠️ ·
  opera sus propios recursos. Todo recortado a su sub-árbol.
- **👤 Cliente** — gestiona **sitios** (DB, FTP, DNS, SSL, apps 1-click), **emails**
  (buzones, reenviadores, alias), **dominios** (registro, DNS, contactos) y **VPS**
  (energía, SO, SSH por claves, backups, firewall). Nada de administración.

## Submódulos por módulo de operación

- **Sitios web** — Sitios · Bases de datos · Archivos/FTP · DNS · SSL · Apps 1-click · Avanzado.
- **Emails** — Buzones · Reenviadores · Alias · Catch-all · Registros.
- **Dominios** — Registro · DNS · Contactos · Transferencia.
- **VPS** — Energía (start/stop/reboot) · Reinstalar SO · Acceso SSH (por claves) · Backups · Firewall.
- **Object Storage** — Buckets (crear/listar/público-privado/borrar) · Conexión S3 (endpoint). Ver `docs/15`.

## Dónde se registra un reseller

Menú **Equipo** (`/panel/team`) → **Invitar reseller** (nombre + email). Crea un
**sub-tenant hijo** con marca blanca + una invitación por email. Cuando esa persona
se registra con ese email, `bootstrapMembership` honra la invitación y entra como
`reseller_admin` con su propio panel. (Análogo: **Invitar cliente** → se une como
`customer` a tu tenant.)

## Cómo está construido (capas)

```mermaid
graph LR
  UI["Panel<br/>(HTML server-rendered)"] --> CP["control-plane<br/>(Hono / Workers)"]
  CP --> DR["Drivers por capability<br/>agent · db · demo"]
  DR --> CORE["core<br/>(dominio puro)"]
```

Cada función se resuelve por **capability** con 3 implementaciones: `agent:*` (HTTP
real contra el agente del Nodo), `db:*` (persistente en Postgres) y `demo`
(memoria, tests). El worker elige `agent` vs `db` según si el recurso tiene un Nodo
atachado → “enchufar” infraestructura real es atachar un Nodo, sin tocar el core.

## Estado

✅ **En producción:** núcleo de dominio, multi-tenancy + scoping, auth real, panel
por rol, los 4 módulos de cliente, los 5 de administración, i18n/a11y/cuotas,
hardening (CSRF + cifrado en reposo), SSH por claves.

⏭️ **Pendiente (depende de ti / externos):** MercadoPago (redirect + webhook),
alta sobre Nodos reales (agente Go), OAuth + verificación de email (mailer),
logo/colores de marca, métricas reales, rate-limit.

## Decisiones abiertas (producto)

- **DP-INFRA — ¿el reseller administra Nodos?** Hoy `adminOnly` habilita
  `/panel/infra` a owner y reseller por igual. Alternativa: restringir Nodos al
  owner (infra física centralizada; el reseller revende capacidad). Cambio mínimo
  (`adminOnly` → un guard `ownerOnly` en las rutas `/panel/infra/*`).
- **DP-AISLAMIENTO — ¿cada cliente es un compartimento estanco?** Hoy
  `inviteCustomer` añade al cliente como miembro de tu tenant (comparten alcance,
  scoping por `subtree`). Si cada cliente final debe estar aislado de los demás:
  (a) cada cliente = su propio **tenant hoja**, o (b) **ownership por usuario** en
  los recursos + filtro de scoping. Decide qué significa “cliente” para tu producto.
