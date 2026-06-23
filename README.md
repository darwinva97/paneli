# Paneli

**Plataforma multi-tenant de hosting y automatización de infraestructura.**
Cualquiera que instale Paneli puede montar su propio Hostinger/cPanel — vender
hosting directo, habilitar resellers con marca blanca, y aprovisionar
infraestructura de varios proveedores de forma dinámica.

> Evolución del control plane de **Bezenti** (apps/api + apps/agent), llevado a
> producto independiente, multi-tenant y comercial. Ver
> [docs/06-roadmap-and-migration.md](docs/06-roadmap-and-migration.md).

---

## El modelo en una imagen

Paneli separa **5 capas** que la gente suele confundir. Mantenerlas separadas es
lo que permite soportar cPanel + Hostinger + resellers + marketplace sin rehacer
nada después.

```
COMERCIAL    Plan (+ Complementos) ──vende──▶ Suscripción ──factura──▶ Pasarela
                  │ entitlements = QUÉ + CUÁNTO                │ provisiona
TÉCNICO      Tipo de Servicio (web, node, email, db, dns…)     │
                  │ define dimensiones de cuota + driver        ▼
RECURSOS     Recurso/Instancia (el sitio, el buzón, la BD) ──corre en──┐
INFRA        Nodo (con Capacidades) ──vive en──▶ Proveedor             │
TENENCIA  ▏ Tenant: Owner ▶ Resellers ▶ Clientes — envuelve TODO lo de arriba
```

El detalle completo está en [docs/01-domain-model.md](docs/01-domain-model.md).

## Principio rector

Un **Plan** se define en **3 ejes independientes**:

1. **Qué** tipos de servicio incluye (web + email + db…).
2. **Cuánto** de cada uno (límites multidimensionales por tipo de servicio).
3. Lo **comercial** (precio, ciclo, moneda, quién puede venderlo).

Esto desacopla "qué ofreces" de "cuánto" de "cómo lo cobras", y permite agregar
un tipo de servicio nuevo sin tocar los planes existentes.

## Glosario (vocabulario canónico)

| Término (úsalo) | Equivalente | Qué es |
|---|---|---|
| **Proveedor** | Hetzner/Vultr… | Fuente de infraestructura cruda |
| **Nodo** + **Capacidades** | Server | VPS aprovisionado; declara qué tipos de servicio hospeda |
| **Tipo de Servicio** | feature/service | Capacidad provisionable (`web`, `email`, `db`…); define cuotas + driver |
| **Plan** | cPanel "package" / WHMCS "product" / Hostinger "plan" | Lo que se **vende**; bundle de entitlements |
| **Entitlement** | "límites del plan" | Un tipo de servicio incluido + sus cantidades/límites |
| **Complemento (Add-on)** | upgrade/extra | Extra a-la-carte (buzón +1, +10 GB, IP dedicada…) |
| **Suscripción** | order/subscription | Compra activa de un Plan(+complementos); dispara el provisioning |
| **Recurso / Instancia** | el sitio/buzón/BD real | Lo provisionado; consume un entitlement; corre en un Nodo |
| **Tenant** | owner/reseller | Quién posee y vende. Owner = raíz; resellers = hijos |
| **Brand / Tema** | white-label | Branding + dominio del panel + tema, por tenant |
| **Pasarela** | payment gateway | Config de cobro por tenant (Culqi/Stripe/MercadoPago…) |
| **Catálogo / Marketplace** | Softaculous++ | Apps/temas/complementos instalables (open + privados) |

**Términos a evitar:** "Paquete" (= sinónimo de **Plan**, solo para marketing) y
"Servicio" suelto (ambiguo → parte en **Tipo de Servicio** y **Recurso**).

## Decisiones tomadas

Ver [DECISIONS.md](DECISIONS.md). Resumen:

- **D-001 — Negocio:** Owner vende directo **y** habilita resellers (marca
  blanca) desde el día 1.
- **D-002 — Infra del reseller:** ambas — revender el pool del owner
  (mayorista) **y** traer su propia infra (BYO).
- **D-003 — Arranque:** validar el modelo (este repo de diseño) antes de código.

## Documentos

| Doc | Contenido |
|---|---|
| [01 — Modelo de dominio](docs/01-domain-model.md) | Capas, entidades, ERD, ciclo de vida, ejemplos |
| [02 — Infra y provisioning](docs/02-infrastructure-and-provisioning.md) | Tipos de servicio, nodos/capacidades, proveedores, scheduler, dinamismo |
| [03 — Comercial y billing](docs/03-commercial-and-billing.md) | Planes, complementos, suscripciones, facturas, pasarelas |
| [04 — Tenancy y resellers](docs/04-tenancy-and-resellers.md) | Árbol de tenants, mayorista+BYO, marca blanca, métricas roll-up |
| [05 — Marketplace](docs/05-marketplace.md) | Catálogo de apps/temas/complementos |
| [06 — Roadmap y migración](docs/06-roadmap-and-migration.md) | Fases + mapeo desde Bezenti |
| [07 — Portabilidad](docs/07-platform-portability.md) | Paneli corre en Cloudflare/Vercel/VPS/Neon/Supabase/Upstash (ports & adapters) |

> **Infra a todo nivel:** además de VPS y hosting web, Paneli ofrece servicios
> **gestionados (agentless)** — Object Storage S3 (R2/S3/B2/MinIO), Postgres
> (Neon/Supabase), cache Redis (Upstash), edge-deploy (Vercel/CF). Mismo modelo,
> driver en modo `managed`. Y la propia plataforma es **portable** (doc 07).

## Estado

🚧 **Fase 1 — cimientos (en curso).** Modelo validado (docs). Scaffolding del
monorepo iniciado:

- `packages/core` — dominio puro (dialecto-agnóstico): catálogo de Tipos de
  Servicio, cómputo de entitlements (3 ejes), puertos de plataforma e interfaces
  de driver.
- `packages/db` — schema **Postgres** (Drizzle) de todas las entidades.

> ⚠️ El código de Fase 1 es un **primer borrador sin verificar** (el entorno no
> tiene pnpm/tsc todavía). Al montar el toolchain: `pnpm install` →
> `pnpm -r typecheck` → `pnpm --filter @paneli/db db:generate`. Espera ajustes
> menores de tipos en la primera compilación.

Pendientes para avanzar: cerrar **DP-A** (pasarela inicial) y **DP-E** (branding)
en [DECISIONS.md](DECISIONS.md); luego Fase 2 (tenancy + auth + scoping).

La estructura de código propuesta está en
[docs/01-domain-model.md](docs/01-domain-model.md#estructura-de-código-propuesta).
