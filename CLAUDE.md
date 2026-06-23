# CLAUDE.md — guía viva del repo Paneli

Documento que se **mantiene sincronizado** con el estado real del proyecto.
Actualízalo en cada cambio significativo (arquitectura, fase, convención,
decisión). Es la fuente de verdad operativa para trabajar aquí.

## Qué es

Paneli: plataforma **multi-tenant** de hosting y automatización de infraestructura
("tu propio Hostinger/cPanel"). Owner vende directo + resellers con marca blanca.
Evolución del control plane de Bezenti (el agente Go se reusa). Diseño completo en
`docs/` (empieza por `docs/01-domain-model.md`); decisiones en `DECISIONS.md`.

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
  db/     # schema Postgres (Drizzle) de todas las entidades
  (futuro) drivers/, auth/, ui/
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
- Extensibilidad por 3 familias de drivers (Provider/Gateway/App) — añadir uno =
  un adaptador nuevo, sin tocar el core.

## Comandos

```
pnpm install
pnpm -r typecheck            # tsc --noEmit por paquete
pnpm test                    # vitest run (raíz, sobre packages/**/*.test.ts)
pnpm --filter @paneli/db db:generate   # migraciones Drizzle (necesita DATABASE_URL)
```

## Estado actual

- ✅ Fase 0 — modelo (docs 01-07).
- ✅ Fase 1 — cimientos: `packages/core` + `packages/db` (CI verde).
- ✅ Metodología — CLAUDE.md vivo + Vitest + CI (typecheck + tests).
- ✅ Dominio con tests (CI verde): `entitlements`, `service-types`, `placement`
  (scheduler), `tenancy` (árbol de tenants + scoping `canAccess`/`subtree`).
- 🚧 Fase 2 — `apps/control-plane` (Hono) con **scoping multi-tenant** (TenantTree
  vía `assertAccess`/`scopeTenantIds`), app factory con DI, tests HTTP en memoria
  (`app.request()`). Adaptador Postgres del puerto Database en `@paneli/db`
  (`createPostgresDb`). **Pendiente:** auth real better-auth + wiring DB +
  test de integración contra Postgres en CI.
- ⏭️ Fase 3 — comercial + provisioning (planes, suscripciones, scheduler→drivers,
  billing `manual`+MercadoPago).

Decisiones clave cerradas: D-009 (portabilidad/Postgres-first), D-010 (pasarela
agnóstica: `manual` + MercadoPago), D-011 (Paneli=producto, Bezenti=tenant owner).
