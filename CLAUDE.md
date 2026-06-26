# CLAUDE.md — guía viva del repo Paneli

Documento que se **mantiene sincronizado** con el estado real del proyecto.
Actualízalo en cada cambio significativo (arquitectura, fase, convención,
decisión). Es la fuente de verdad operativa para trabajar aquí.

## Qué es

Paneli: plataforma **multi-tenant** de hosting y automatización de infraestructura
("tu propio Hostinger/cPanel"). Owner vende directo + resellers con marca blanca.
Evolución del control plane de Bezenti (el agente Go se reusa). Diseño completo en
`docs/` (empieza por `docs/01-domain-model.md`); decisiones en `DECISIONS.md`.
**Mapa de la interfaz y los roles** (qué ve/configura owner/reseller/cliente):
`docs/14-interfaz-y-roles.md` + gráfico visual `docs/interfaz-roles.html`.

## Metodología de trabajo (OBLIGATORIA, en este orden)

Para cada unidad de trabajo:

1. **Análisis** — qué se va a hacer y por qué; revisar docs/DECISIONS afectados.
2. **Documentación** — actualizar `docs/`, `DECISIONS.md` y **este CLAUDE.md**
   ANTES de codear. La doc va por delante y se autosincroniza.
3. **Tests primero** — escribir tests (unit, e2e según aplique) que codifiquen la
   spec, antes de la implementación.
4. **Implementación** — hasta que los tests pasen.
5. **Verificación por CI** — este entorno NO tiene pnpm/tsc/node; **la verdad es el
   CI** (`.github/workflows/ci.yml`: typecheck + tests). No se da por hecho nada
   hasta que el CI está en verde. Tras push, observar el run y arreglar.

> Decisiones: las toma el agente y se registran como ADR en `DECISIONS.md`.

## Arquitectura / estructura

Monorepo pnpm. DB **Postgres** (Drizzle), runtime **Hono** (agnóstico), dominio en
**ports & adapters** (el core no conoce infra).

```
packages/
  core/   # dominio PURO (sin deps de plataforma): service-types, entitlements,
          # placement (scheduler), ports (Database/Cache/Blob/Queue/Mailer/Cron),
          # drivers (interfaces ComputeProvider/ManagedProvider/ServiceDriver/AppDriver/Gateway)
  db/     # schema Postgres (Drizzle) + adaptador createPostgresDb + repos
  drivers/ # adaptadores concretos (implementan interfaces de core):
           # gateways (manual ✅; mercadopago/stripe…), providers, apps, service drivers
  (futuro) auth/, ui/
apps/
  control-plane/   # API multi-tenant (Hono): scoping (TenantTree), context (actor),
                   # app factory con DI. Wiring real DB/auth pendiente.
  (futuro) agent/ (Go, de Bezenti), panel/
docs/     # diseño (01-07)
```

## Vocabulario canónico (NO desviarse)

Proveedor → Nodo(+Capacidades) → **Tipo de Servicio** → **Plan**(+Entitlements) →
**Complemento** → **Suscripción** → **Recurso**, todo bajo **Tenant** (owner=raíz,
resellers=hijos). NO usar "paquete" ni "servicio" suelto. Un Plan = 3 ejes
independientes (qué tipos / cuánto / comercial).

## Convenciones de código

- **TypeScript** estricto (`tsconfig.base.json`: strict, noUncheckedIndexedAccess,
  exactOptionalPropertyTypes, verbatimModuleSyntax, isolatedModules).
- **Imports relativos SIN extensión** (`./foo`, no `./foo.js`): compatible con
  `moduleResolution: Bundler` (tsc) y con Vitest.
- **`packages/core` es puro**: prohibido importar nada de plataforma (CF, Node,
  drivers concretos). Solo tipos/lógica. Lo de infra entra por puertos.
- Comentarios y docs en **español**; identificadores de código en inglés.
- Postgres-first; nada acoplado a Cloudflare en el core.
- Extensibilidad por familias de drivers (Provider/Service/**Management**/App/
  Gateway) — añadir uno = un adaptador nuevo, sin tocar el core. `Management`
  (D-012) = operar dentro de un Recurso activo (SiteOps/FileOps/DatabaseOps/
  DnsOps/SslOps); base del panel de cliente (`docs/08`).

## Comandos

```
pnpm install
pnpm -r typecheck            # tsc --noEmit por paquete
pnpm test                    # vitest run (packages/** y apps/**/*.test.ts)
pnpm --filter @paneli/db db:push      # aplica el schema (necesita DATABASE_URL)
pnpm --filter @paneli/db db:generate  # genera migraciones Drizzle
```

## Despliegue (EN VIVO)

- **Worker**: `https://paneli-control-plane.darwin-sva-97.workers.dev` (`/health` 200,
  Worker→Neon verificado). Redeploy: `gh workflow run deploy.yml`
  (`.github/workflows/deploy.yml` = drizzle-kit push a Neon + wrangler deploy + secret).
  Secrets en GitHub: `NEON_DATABASE_URL`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`.
- **DB**: **Neon** (project `paneli`) → adaptador `createNeonDb` (HTTP, sirve en
  Workers). `createPostgresDb` (node-postgres/TCP) para VPS/Node/CI.
- **Runtime**: **Cloudflare Workers** → `apps/control-plane/src/worker.ts` +
  `wrangler.jsonc`. `sideEffects:false` en libs para que esbuild deje `pg` fuera.
- **Object storage**: **Cloudflare R2** (S3-compatible) para el puerto Blob
  (backups/exports) y para ofrecer `object-storage` a clientes. Se añade como
  binding R2 en wrangler cuando entren los backups (no bloquea el primer deploy).
- El código es portable por diseño (ports & adapters): el mismo control-plane
  corre en Workers/Vercel/VPS cambiando adaptadores.

## Tests

- **Unit**: puro/in-memory (incl. `app.request()` de Hono). Corren siempre.
- **Integración (e2e de datos)**: contra Postgres real; `describe.skipIf(!DATABASE_URL)`
  → se omiten si no hay DB. En CI hay un servicio `postgres:16` + `drizzle-kit push`,
  así el scoping se valida contra una BD real.

## Estado actual

- ✅ Fase 0 — modelo (docs 01-07).
- ✅ Fase 1 — cimientos: `packages/core` + `packages/db` (CI verde).
- ✅ Metodología — CLAUDE.md vivo + Vitest + CI (typecheck + tests).
- ✅ Dominio con tests (CI verde): `entitlements`, `service-types`, `placement`
  (scheduler), `tenancy` (árbol de tenants + scoping `canAccess`/`subtree`).
- ✅ Fase 2 (núcleo) — scoping multi-tenant verificado **e2e**: `apps/control-plane`
  (Hono) con `assertAccess`/`scopeTenantIds` (tests HTTP), `@paneli/db`
  `createPostgresDb` + `subscriptionsRepo`, y test de **integración contra Postgres
  real** en CI (48 tests verdes). **Pendiente Fase 2:** auth real better-auth
  (sesión → Actor) + wiring del entrypoint (DB + árbol desde DB).
- ✅ Fase 3 (dominio puro completo, con tests) — `subscription` (máquina de
  estados → efecto sobre recursos), `provisioning` (`planResources`),
  `orchestration` (`planProvisioning` = plan + placement por item). Junto a
  `entitlements`/`placement`/`tenancy`, el núcleo que decide TODO está cerrado.
  + `executor` (`executePlan`: corre el plan despachando por placement a handlers
  inyectados, aísla fallos) + `billing` (`buildInvoice`/`prorate`/dunning).
  `@paneli/drivers` con gateway `manual`. **`subscribe`** (`subscribeAndProvision`:
  alta end-to-end pura con deps inyectadas — plan→suscripción→factura→cobro→activa
  →plan provisioning→executePlan→persiste). `@paneli/db` repos del alta
  (loadPlan/createSubscription/createInvoice/createResources…) + **test de
  integración del alta completa contra Postgres**. Gateways `manual` +
  **`mercadopago`** (Checkout Pro: charge→preferencia+`redirectUrl`,
  parseWebhook→paid/failed). `agent:web`. **DESPLEGADO en CF Workers + Neon.**
  **Pendiente:** ruta HTTP de alta + webhook MercadoPago en control-plane, drivers
  `agent:email/db/dns`, builder de planes en API.
- ✅ **Auth real (better-auth)** — email/contraseña + plugin **admin** (roles/ban/
  impersonation), adaptador Drizzle sobre Neon, montado en `/api/auth/*`. Bootstrap:
  cada signup crea su propio tenant owner (owner_admin). Sesión→Actor vía membresía.
  **Verificado EN VIVO** (sign-up→dashboard owner). Listo para `socialProviders`.
- ✅ **Panel (frontend v1)** — server-rendered en el Worker (`panel.ts`): login
  email/contraseña (llama a better-auth) + dashboard role-aware (owner/reseller/
  cliente) usando scoping. Vistas puras con tests.
- ✅ **Panel de cliente (loop de hosting compartido COMPLETO)** — `docs/08` + D-012.
  Módulo **Sitios web**, 5 slices: **(1) Sitios · (2) Bases de datos · (3) Archivos/FTP
  · (4) DNS · (5) SSL** — todos en vivo. Base: `core/management.ts` (`ManagementDriver`
  = `SiteOps`/`DatabaseOps`/`FileOps`/`DnsOps`/`SslOps`), drivers `agent:web*` (real,
  contra el agente) + `db:web` (persistente en `resource_items`, fiable entre
  isolates) + `demo*` (in-memory, tests), `resolveManager` en el worker. Sidebar
  contextual con divulgación progresiva; phpMyAdmin y gestor de archivos = deep-links.
  + **Autoinstalador 1-click** (`AppOps`: WordPress/WooCommerce/Joomla/PrestaShop).
  Pendiente del módulo: Rendimiento, Avanzado (SSH/PHP/Cron/Git).
- 🚧 **Módulo Emails (panel de cliente)** — `docs/10`. Recurso Tipo `email`;
  superficie `EmailManager` (`core/email.ts`) con **Buzones/Reenviadores/Alias** ✅
  (Catch-all/Registros ⏭️). Drivers `agent:email` (real) + `db:email` (persistente
  en `resource_items`); `resolveEmailManager` en el worker. `/panel/emails` (índice)
  → `/panel/emails/:id?m=<submódulo>`. Nav principal Inicio/Sitios web/Emails.
- 🚧 **Módulo Dominios (panel de cliente)** — `docs/09`. Recurso Tipo `domain`;
  `DomainManager` (`core/domains.ts`): **DNS** (reusa `DnsOps`) + **Contactos** ✅
  (Transferencia ⏭️). Driver `db:domain`; `registerDomain` (registro simulado con
  unicidad global). `/panel/domains` (portafolio+registro) + nav Inicio/Sitios/Emails/Dominios.
- 🚧 **Módulo VPS (panel de cliente)** — `docs/11`. Recurso Tipo `vps`; `VpsManager`
  (`core/vps.ts`): instancia con **energía (start/stop/reboot) + reinstalación de OS**
  (`VPS_TEMPLATES`) + acceso SSH + **Backups** + **Firewall** ✅. Driver `db:vps` (estado en
  `resource_items` kind `vps`, `onConflictDoUpdate`). `/panel/vps` + nav
  Inicio/Sitios/Emails/Dominios/VPS.
- ✅ **Módulo Object Storage (panel de cliente)** — `docs/15` + D-013. Recurso Tipo
  `object-storage` (S3); `ObjectStorageManager`/`BucketOps` (info/list/create/
  setAccess/delete **buckets** público-privado). Driver `db:object-storage`
  (metadatos en `resource_items` kind `bucket`); `managed:r2`/`agent:minio` reales
  cuando se atache backend. `/panel/storage` (índice + buckets + conexión S3) en nav
  y dashboard. **Ultra liviano: el panel solo gestiona metadatos; los objetos los
  mueve el cliente con su propia herramienta S3** (no proxiamos bytes). **VERIFICADO
  EN VIVO. 5 módulos raíz del panel completos.** Bases MySQL/Postgres pospuestas (el
  Tipo ya existe en el catálogo).
  + **Access keys S3 (D-013)**: `AccessKeyOps` (crear/listar/revocar); el secreto se
  muestra **una sola vez** y se guarda **cifrado en reposo** (`dbObjectStorage(db,
  {encrypt})` ← `encryptSecret`/`SECRETS_KEY`, mismo patrón que el token de agente).
  VERIFICADO EN VIVO. Pendiente: rotar clave + uso real (sizeBytes/objects).
- ✅ **Inicio** (dashboard con conteos por módulo + accesos rápidos) · **UX/i18n
  (es/en) + a11y** (selector de idioma en footer, landmarks, focus, responsive) ·
  **Cuotas** (entitlements del plan aplicados en TODOS los módulos: sitios, **bases,
  buzones y buckets** muestran "usado/límite" y bloquean el alta al tope; dep genérico
  `itemQuota`, helpers `quotaOf`/`quotaBlocked`. VERIFICADO EN VIVO. Falta: disco/BW
  por métricas reales, y dominios/forwarders/alias si se quieren limitar).
- ✅ **Infraestructura — Nodos (`docs/12`)**: vista owner/reseller para registrar
  Nodos (agentUrl+token+capacidades), **ping** (health-check), borrar y **atachar a
  un Recurso** → activa el path `agent:*` real. **Puente a producción**: registrar el
  Nodo real + atacharlo y el panel opera contra el agente (el agente Go debe exponer
  los endpoints de docs/08 y docs/10).
- ✅ **Catálogo de proveedores VPS + capacidad (D-016)**: `core/capacity.ts` (puro) —
  `PROVIDER_CATALOG` (Hetzner/Contabo/DigitalOcean/Vultr/Linode/OVH/Hostinger, precios
  ref. `CATALOG_AS_OF`=2026-06) + `estimateCapacity` (min RAM/disco/CPU con supuestos
  ajustables) + `pricePerClient`. `/panel/capacity` (admin, enlace desde Infra) tabla:
  por plan, clientes WordPress/WooCommerce/Laravel/estático/10GB + **costo/cliente**;
  supuestos (reserva SO + densidad clientes/vCPU) recalculables por querystring.
  **VERIFICADO EN VIVO** (Contabo VPS10 = €0.31/cliente WP). Precios = REFERENCIA
  (marcado; persistir/editar por tenant = slice posterior).
- ✅ **Flujo comercial (`docs/13`)**: `/panel/plans` (builder: precio/ciclo +
  entitlements por tipo) → **Contratar** (`subscribeManual`: suscripción+factura) →
  `/panel/invoices` → **Marcar pagada** (`payInvoiceManual`: activa + provisiona un
  Recurso `db:*` por entitlement). Gateway **manual** (día 1). Enlaces desde el Inicio.
- ✅ **Transferencia bancaria con comprobante + revisión (D-015)**: `/panel/invoices`
  es **role-aware** — el **cliente** ve SUS facturas y sube una **foto/PDF** del
  comprobante (multipart, valida tipo + ≤8 MB; archivo en **R2** vía `BlobPort`,
  binding `BLOB`→`paneli-proofs`); queda **`pending`** (tabla `payment_proofs`, la
  factura sigue `open`). El **admin** ve la **cola de revisión**, abre el archivo
  (ruta servida scoped) y **aprueba** (`reviewPaymentProof`→`payInvoiceManual`: paga
  + aprovisiona) o **rechaza**. **VERIFICADO EN VIVO** (PNG round-trip por R2 +
  aprobar provisiona). El binding R2 degrada con gracia si falta.
  + **Datos bancarios por tenant** (`payment_instructions`): el admin edita "a qué
  cuenta transferir" en `/panel/invoices`; el cliente los ve al pagar. + **Aviso del
  resultado**: in-app (rechazado → la factura ofrece **Reintentar**); y **email** vía
  `notifyProofResult`→adapter **Resend** en el worker (`sendMail`, **creds-gated**:
  no-op sin `RESEND_API_KEY`+`MAIL_FROM`). VERIFICADO EN VIVO (rechazo no aprovisiona
  + reintento aprueba y provisiona; cliente real por invitación ve el intro y NO el
  editor admin). **Para activar emails reales:** añadir `RESEND_API_KEY` + `MAIL_FROM`
  como secrets del Worker.
- ✅ **Equipo / invitaciones**: `/panel/team` (owner/reseller) invita **clientes**
  (se unen a tu tenant) o **resellers** (crea sub-tenant hijo + rol reseller_admin).
  Tabla `invitations` (por email); `bootstrapMembership(userId, email)` honra la
  invitación pendiente al registrarse (si no, crea owner). Enlace desde el Inicio.
- ✅ **White-label por tenant**: `/panel/brand` (owner/reseller) define nombre de
  marca + email soporte + idioma (tabla `brands`). Un middleware resuelve la marca
  del tenant del actor y reemplaza "Paneli" en todo el panel (nombre + idioma por
  defecto). Aplica a sus clientes/resellers (heredan el tenant). Enlace desde el Inicio.
- ✅ **White-label v2 (D-014): dominio propio + diseño**: `brands` añade `panelDomain`
  (host vanity, único), `logoUrl`, `colors` (primario). El middleware resuelve la
  marca **por `Host`** (login branded pre-sesión) y si no, por el tenant del actor;
  luego **inyecta** el color (var CSS `--brand`, con `safeColor`) y el **logo** en la
  cabecera de cualquier página del panel. `/panel/brand` gana logo/color/dominio. El
  enganche del host al Worker (Cloudflare for SaaS custom hostname + DNS) es paso de
  infra del owner; el app-layer (resolución por Host + diseño) está verificado.
- ✅ **Hardening**: **CSRF** (middleware de Origin en POST `/panel/*`) + **cifrado de
  secretos en reposo** (`crypto.ts` AES-GCM; el token de agente se cifra al crear el
  Nodo y se descifra al usarlo; clave `SECRETS_KEY` env/secret, no-op sin ella).
- ✅ **Todos los submódulos visibles** (ningún "pronto"): los últimos (Sitios→Avanzado,
  Emails→Catch-all/Registros, Dominios→Transferencia) son **paneles informativos** (su
  backend real llega con el Nodo/agente/registrador).
- ⏭️ **Solo queda lo que depende de ti o de servicios externos:** MercadoPago
  (redirect + **webhook**) con tus credenciales; alta sobre **Nodos reales** con el
  agente Go (`subscribeAndProvision` completo); OAuth + verificación de email (mailer);
  logo/colores de marca; métricas reales; rate-limit.

Decisiones clave cerradas: D-009 (portabilidad/Postgres-first), D-010 (pasarela
agnóstica: `manual` + MercadoPago), D-011 (Paneli=producto, Bezenti=tenant owner).
