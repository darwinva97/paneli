# Decisiones de arquitectura (ADR)

Registro append-only de decisiones. Cada una: contexto, decisión, consecuencia.

---

## D-001 — Negocio: Owner directo + Resellers desde el día 1
**Contexto:** Paneli debe permitir que quien lo instale monte su propio
Hostinger, vendiendo directo y habilitando revendedores con marca blanca.
**Decisión:** El modelo es multi-tenant desde el inicio. El Owner es el tenant
raíz y vende a clientes directos; además puede dar de alta Resellers (tenants
hijos) con marca blanca, sus propios planes, pasarela y clientes.
**Consecuencia:** El scoping por `tenantId` es transversal y se diseña desde la
Fase 2, no se parchea luego. La tenencia envuelve todas las demás capas.

## D-002 — Infra del reseller: Mayorista **y** BYO
**Contexto:** Un reseller puede no tener infra propia, o sí tenerla.
**Decisión:** Soportar ambos: (a) **mayorista** — revende el pool de Nodes del
Owner (el Owner le factura `wholesalePrice`); (b) **BYO** — el reseller conecta
sus propios Providers y sus clientes caen en sus Nodes (el Owner cobra
licencia/fee). Un reseller puede usar ambos a la vez.
**Consecuencia:** `Provider` y `Node` llevan `tenantId`. El Scheduler filtra
nodes por tenant. El flujo de dinero tiene dos variantes.

## D-003 — Arranque: validar el modelo antes de código
**Contexto:** El modelo conceptual es lo más importante a acertar.
**Decisión:** Crear el repo `paneli` y volcar aquí el diseño (este conjunto de
docs) para validarlo antes de escribir código.
**Consecuencia:** Fase 0 = solo documentación. El código empieza en Fase 1 una
vez validado el modelo.

## D-004 — Nomenclatura canónica
**Contexto:** "Paquetes / planes / servicios / infraestructura" se confundían.
**Decisión:** Vocabulario fijo (ver README/glosario): **Proveedor → Nodo(+Capacidades)
→ Tipo de Servicio → Plan(+Entitlements) → Complemento → Suscripción → Recurso**,
bajo **Tenant**. Se descarta "Paquete" como entidad (sinónimo de Plan) y
"Servicio" suelto (se parte en Tipo de Servicio y Recurso).
**Consecuencia:** Todos los docs, schema y UI usan estos términos.

## D-005 — Plan = 3 ejes independientes
**Contexto:** Hay que soportar planes que combinan N tipos de infra con cantidades
independientes, sin rigidez tipo cPanel.
**Decisión:** Un `Plan` se compone de `PlanEntitlement[]` (eje QUÉ), cada uno con
`limits` cuyo shape define el `ServiceType.quotaDimensions` (eje CUÁNTO),
separado de precio/ciclo/visibilidad (eje COMERCIAL).
**Consecuencia:** Agregar un Tipo de Servicio no requiere migrar planes; el builder
de planes es genérico y data-driven.

## D-006 — Extensibilidad vía 3 familias de drivers
**Contexto:** Proveedores, pasarelas y apps deben ser pluggables.
**Decisión:** Tres interfaces de adaptador en `packages/drivers`: **Provider**
(crear/borrar VPS, snapshots), **Gateway** (cobrar/webhooks), **App/ServiceType**
(provisionar/instalar vía agente). Más `custom HTTP` para providers sin código.
**Consecuencia:** Añadir Vultr/DO, Culqi/Stripe, o WordPress/n8n = un driver nuevo,
sin tocar el core.

## D-007 — Proveedores gestionados (agentless) además de compute
**Contexto:** No toda la infra es un VPS con agente; hay servicios por API
(Neon, Upstash, S3/R2, Vercel, Supabase).
**Decisión:** `Provider` tiene `category: compute | managed`. Un driver de
`ServiceType` corre en modo `agent` (en un Node) o `managed` (API, sin Node). Por
eso `Resource.nodeId` y `Resource.providerId` son ambos opcionales (uno u otro).
**Consecuencia:** El Scheduler ramifica por modo. Se pueden ofrecer servicios
gestionados sin tener servidores propios.

## D-008 — Object Storage (S3) como Tipo de Servicio de primera clase
**Contexto:** Pedido explícito: ofrecer almacenamiento tipo S3 a todo nivel.
**Decisión:** `object-storage` S3-compatible es un `ServiceType`, en sabores
gestionado (R2/S3/B2) o self-hosted (MinIO en un Node), con la misma interfaz
(endpoint, bucket, keys, cuota GB/objetos/buckets).
**Consecuencia:** Entra en planes/entitlements como cualquier otro servicio;
usable también como backing de backups del propio Paneli.

## D-009 — Portabilidad de la plataforma (ports & adapters) + Postgres-first
**Contexto:** Quien instale Paneli debe poder desplegarlo en Cloudflare, Vercel,
una VPS, con DB en Neon/Supabase, cache en Upstash, blob en S3/R2, etc.
**Decisión:** Arquitectura hexagonal: `packages/core` puro habla con puertos
(Database, Cache, Blob, Queue, Mailer, Cron, Runtime); adaptadores por plataforma;
config de despliegue elige cuál. **DB primaria = Postgres** (corre en
Neon/Supabase/VPS y en Workers vía Hyperdrive); D1 queda como adaptador opcional.
API en **Hono** (Workers/Vercel/Node). El agente Go ya es portable.
**Consecuencia:** Resuelve el dialecto de `packages/db` (Postgres). Nada de
plataforma se importa en el core.

## D-010 — Pasarela agnóstica; MercadoPago primero + `manual` de día 1
**Contexto:** El cobro debe ser agnóstico, y el primer proveedor debe ser fácil de
onboardear para **persona natural/profesional con negocio** (no empresa formal).
**Decisión:** La interfaz `Gateway` es agnóstica (cualquier pasarela es un
adaptador). Dos arrancan:
- **`manual`** (día 1, cero onboarding): Yape/PLIN/transferencia/efectivo; el admin
  marca la factura como pagada. No requiere cuenta de pasarela.
- **MercadoPago** (primer adaptador automático): el más fácil en LatAm para
  personas naturales (sin empresa formal), soporta tarjetas + Yape en Perú vía
  Checkout. Culqi/Stripe/PayPal vienen después como adaptadores.
**Consecuencia:** El motor de billing no asume ninguna pasarela. `manual` permite
cobrar desde el día 1 sin integración.

## D-011 — Paneli es el producto; Bezenti es el tenant owner
**Contexto:** ¿Cómo conviven Paneli (software) y Bezenti (marca de hosting)?
**Decisión:** **Paneli** = el software/plataforma. **Bezenti** = el **tenant raíz
(owner)** que corre sobre Paneli (dogfooding). Los clients/projects actuales de
Bezenti migran como Subscriptions/Resources del tenant Bezenti.
**Consecuencia:** La migración (Fase 3+) importa Bezenti como owner tenant. El
branding del owner (panel.bezenti.com, logo) es su `Brand`.

## D-012 — Operaciones de gestión = 4ª familia de driver (`ManagementDriver`)
**Contexto:** El panel de cliente (clase cPanel/hPanel; ver `docs/08`) exige
**operar dentro** de un Recurso ya activo (crear sitios, BD, DNS, archivos, SSL).
El modelo de drivers solo cubría el ciclo de vida (provision/deprovision).
**Decisión:** Añadir una familia **`ManagementDriver`**, descompuesta en
capacidades opcionales por concern (`SiteOps`, `FileOps`, `DatabaseOps`, `DnsOps`,
`SslOps`). Un driver implementa el subconjunto que soporta; la UI hace
**divulgación progresiva** según las capacidades del Recurso. Las **herramientas
especializadas** (gestor de archivos, phpMyAdmin) se entregan como **deep-link a
app externa**, no se reimplementan dentro del panel. El **loop de hosting
compartido** se construye por slices: Sitios → BD → Archivos → DNS → SSL.
**Consecuencia:** El core gana `management.ts` (puertos puros); `agent:web` gana
implementación de `SiteOps`. No rompe el modelo existente: es aditivo.

## D-013 — Object Storage operacional = `ObjectStorageManager` (buckets) + datos fuera del panel
**Contexto:** D-008 fijó `object-storage` como Tipo; faltaba la superficie de
operación en el panel (como sitios/emails/vps) que el usuario pidió ofrecer.
**Decisión:** Añadir `ObjectStorageManager` con la capacidad `BucketOps`
(info/listBuckets/createBucket/setBucketAccess/deleteBucket). El **panel solo
gestiona METADATOS** del bucket (nombre, acceso público/privado, uso); el
**dato (objetos) nunca pasa por el panel** — el cliente usa su propia herramienta
S3 (aws-cli/SDK/rclone) contra el `endpoint`. Drivers: `db:object-storage`
(metadatos en `resource_items` kind `bucket`, día 1) y `managed:r2`/`managed:s3`/
`agent:minio` (reales, cuando se atache backend). Bases MySQL/Postgres como Tipo
quedan **pospuestas** por pedido explícito (el Tipo ya existe en el catálogo).
**Consecuencia:** Ultra liviano para la infra (no proxiamos bytes). Aditivo: no
toca el core existente. Próximos slices: access keys S3 (cifradas con `crypto.ts`)
y uso real reportado por el driver.

## D-014 — White-label v2: dominio propio del reseller + diseño (logo/color)
**Contexto:** El reseller debe poder servir su panel en su **propio dominio/
subdominio** y **personalizar el diseño**, no solo el nombre.
**Decisión:** Extender `brands` con `domain` (hostname vanity), `logoUrl` y
`primaryColor`. La **marca se resuelve por `Host`** de la petición (no solo por el
tenant del actor) → el login y todo el panel salen branded incluso antes de
identificarse. `layout()` aplica logo + color como variables CSS. El **enganche del
hostname al Worker** (ruta/Custom Hostname de Cloudflare for SaaS + DNS) es paso de
infra del owner; el app-layer (resolución por Host + diseño) se implementa y verifica
enviando el header `Host`.
**Consecuencia:** Aislamiento visual completo por reseller. La verificación de
dominio y el certificado los gestiona Cloudflare for SaaS (fuera del código).

## D-015 — Transferencia bancaria con comprobante + revisión manual
**Contexto:** Además del gateway `manual` (admin marca pagada), se quiere que el
**cliente** pague por **transferencia** adjuntando una foto/PDF, y que un admin
**corrobore** antes de habilitar lo comprado.
**Decisión:** Tabla `payment_proofs` (estado `pending|approved|rejected`); el
archivo va a **R2** (puerto `BlobPort`, binding `BLOB`→bucket `paneli-proofs`),
inyectado por DI (R2 en prod, in-memory en tests). Flujo: cliente sube comprobante
contra una factura abierta → `pending` (la factura sigue `open`, **sin tocar el
enum**) → el admin lo ve en una cola, abre el archivo (ruta servida **scoped**) y
**aprueba** (= `reviewPaymentProof` → reusa `payInvoiceManual`: paga + aprovisiona)
o **rechaza** (la factura sigue abierta, el cliente reintenta). `/panel/invoices`
pasa a ser **role-aware** (cliente: solo SUS facturas + subir; admin: alcance +
cola). Validación: solo `image/*`/`application/pdf`, ≤ 8 MB. El binding R2 degrada
con gracia si falta (no rompe el resto del Worker).
**Consecuencia:** Cobro real desde el día 1 sin pasarela, con prueba auditable. El
`BlobPort` queda dogfooded; mover el storage a otro backend = otro adaptador.

## D-016 — Catálogo de precios de proveedores + planificador de capacidad
**Contexto:** Al dar de alta infraestructura (VPS/proveedor) el reseller necesita
comparar precios reales (Hetzner, Contabo, DigitalOcean…) y saber **cuántos clientes
entran por plan** y el **costo por cliente**.
**Decisión:** `core/capacity.ts` (PURO): `PROVIDER_CATALOG` (planes de referencia con
specs + precio + `CATALOG_AS_OF`), `WorkloadProfile`/`DEFAULT_PROFILES` (recursos por
sitio: WordPress/WooCommerce/Laravel/estático/"10 GB") y `estimateCapacity` =
`min(porRAM, porDisco, porCPU)` con `CapacityAssumptions` ajustables (reserva de
SO/panel + densidad clientes/vCPU). `pricePerClient` = precio ÷ clientes. La página
`/panel/capacity` (admin, enlazada desde Infra) muestra la tabla y recalcula por
querystring. **Precios = REFERENCIA** (cambian/varían por región/impuestos): se marca
en la UI; afinarlos/persistirlos por tenant es un slice posterior.
**Consecuencia:** Decisión de compra basada en datos (costo/cliente). El modelo es
determinista y testeado; el catálogo es data editable sin tocar el core.

---

### Decisiones pendientes (por resolver)
- **DP-B** Cómo medir ancho de banda (¿se factura/limita?).
- **DP-C** Modelo de fee para resellers BYO (por reseller / por cliente / %).
- **DP-D** ¿Se ofrece `container`/Docker? (define si hace falta runtime nuevo).
- **DP-E** ✅ *Resuelto:* los items operacionales (sitios, bases, …) se persisten
  en la tabla `resource_items` (clave = externalRef de la cuenta), no como
  Recursos completos. Backing del ManagementDriver `db:web` (fiable entre isolates,
  sin Nodo). El path real `agent:web` opera contra el agente. Promover un item a
  Recurso facturable queda para cuando haya métricas por sitio.
