# 06 — Roadmap y migración desde Bezenti

## Qué se reusa de Bezenti (no se tira casi nada)

| Bezenti | En Paneli |
|---|---|
| `apps/agent` (Go) | **Igual**, casi sin cambios. Es el ejecutor en cada Node |
| Provisioning Hetzner + custom + bootstrap | Base de los **Provider drivers** |
| Unit (web, targets, share, php-settings, SSL autocert) | Driver `agent:web` |
| Stalwart (buzones) | Driver `agent:email` |
| PowerDNS (zonas) | Driver `agent:dns` |
| Instalador WordPress + SSO | Primer driver `app:wordpress` |
| `node_metrics`/`client_metrics` + heartbeat | Métricas, re-asociadas a Resource/Tenant |
| better-auth (admin/client) | Se extiende a multi-tenant (Membership) |

Lo **nuevo** es el control plane comercial/multi-tenant: `service_types`,
`plans/entitlements`, `subscriptions/resources`, `tenants`, `billing`, scheduler,
white-label, marketplace.

## Mapeo de modelo (Bezenti → Paneli)

```
clients         → Membership(customer) + Subscription
projects        → Resource(serviceType=web)
databases       → Resource(serviceType=db)
email_accounts  → Resource(serviceType=email)
dns_zones       → Resource(serviceType=dns)
plans (rígido)  → Plan + PlanEntitlement[] (dinámico)
nodes           → Node + NodeCapability + tenantId
providers       → Provider + tenantId
(no existía)    → Tenant, Subscription, Invoice, PaymentGateway, Brand, CatalogItem, Addon
```

## Fases

**Fase 0 — Modelo (este repo).** Validar nomenclatura y entidades. ← AQUÍ

**Fase 1 — Cimientos.** `packages/db` con el nuevo schema **(Postgres, D-009)**;
`packages/core` puro con ServiceType registry + cómputo de entitlements + los
**puertos** (Database/Cache/Blob/Queue/Mailer) e interfaces de driver; reframe de
los recursos actuales como `Resource`. Sin UI nueva todavía.

**Fase 2 — Tenancy.** `Tenant`/`Membership`, scoping transversal, roles, auth
multi-tenant. Owner + un Reseller de prueba.

**Fase 3 — Comercial + provisioning automático.** Builder de planes, Subscription,
**Scheduler** (elige node automático), provisioning al activar. Billing con **una**
pasarela (Culqi o Stripe) + suspensión por impago.

**Fase 4 — Resellers completos.** Mayorista + BYO, cuota de reseller, flujo de
dinero en cascada, métricas roll-up.

**Fase 5 — Marca blanca + temas.** `packages/ui` con theming por Brand, dominios de
panel por tenant.

**Fase 6 — Marketplace.** Catálogo de apps/temas, públicos + privados, drivers de
instalación (empezando por WordPress ya hecho).

**Fase 7 — Más infra + pulido.** Providers compute nativos (Vultr/DO) +
**managed (Neon/Upstash/R2/S3/Vercel)**, **object-storage S3** como servicio,
autoescalado de pool, backups/snapshots, más Tipos de Servicio (nodejs/python),
adaptadores de portabilidad (Postgres/Upstash/S3/SMTP/Node), UX tipo Hostinger
(wizard de onboarding, EN/ES), cron, AutoSSL dominios propios.

## Estrategia de migración del Bezenti vivo

Bezenti queda corriendo. Paneli se construye en paralelo. **Bezenti pasa a ser el
tenant raíz (owner) de Paneli** (D-011): cuando Fase 3 esté lista, se importan sus
clients/projects como Subscriptions/Resources del tenant Bezenti (script
idempotente), y `panel.bezenti.com` + su logo son el `Brand` del owner. El **mismo
agente** sirve a ambos durante la transición (solo cambia el control plane).

## Riesgos / decisiones abiertas

- **Scoping multi-tenant** es transversal: hacerlo bien desde Fase 2 (no parchear
  después).
- **Ancho de banda** hoy no se mide → definir cómo (contador en el agente / Unit
  access log) si se va a facturar/limitar.
- **AutoSSL dominios propios** (HTTP-01 cuando el dominio apunta al node) — falta
  en Bezenti; necesario para hosting "de verdad".
- **Aislamiento**: hoy es usuario-Linux + Unit + quota (sin cgroups/contenedores).
  Suficiente para shared; revisar si se ofrece `container`.
