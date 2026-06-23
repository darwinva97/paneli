# 04 — Tenancy, resellers y marca blanca

Implementa las decisiones **D-001** (owner directo + resellers desde el día 1) y
**D-002** (reseller mayorista **y** BYO).

## Árbol de tenants

```
Owner (tenant raíz)
 ├─ Cliente directo A           ← compra Planes del Owner
 ├─ Cliente directo B
 ├─ Reseller X  (kind=reseller)
 │   ├─ Cliente X1              ← compra Planes del Reseller X
 │   └─ Cliente X2
 └─ Reseller Y
     └─ Cliente Y1
```

- Un **Tenant** posee: sus Planes, Addons, Subscriptions, Customers, Brand,
  Pasarelas, CatalogItems y (si BYO) Providers/Nodes.
- Un **Cliente** es un usuario con `Membership(role=customer)` en un Tenant.
- El Owner ve **todo** (directos + resellers + clientes de resellers). Un Reseller
  ve solo **lo suyo**.

## Scoping (la regla transversal #1)

**Toda** query del control plane lleva un `tenantId` de contexto, derivado de:
- el dominio del panel (`Brand.panelDomain`) → identifica el Tenant, **o**
- la `Membership` del usuario autenticado.

Helper único `scope(tenantId)` que se aplica en cada repositorio. Un Reseller
jamás puede leer/escribir fuera de su subárbol. Esto es el grueso del trabajo de
multi-tenancy (cross-cutting, pero mecánico).

> El Owner puede "actuar como" un Reseller (impersonación con `parentId` chain)
> para soporte.

## Dos modos de reseller (D-002)

| | Mayorista (pool del Owner) | BYO (infra propia) |
|---|---|---|
| Infra | Nodes del Owner | Providers/Nodes del Reseller |
| Quién factura la infra | Owner → Reseller (`wholesalePrice`) | nadie (es del reseller) |
| Qué cobra el Owner | margen mayorista | licencia/fee del software |
| Planes | derivados de Planes `resellable` del Owner | propios del Reseller |
| Scheduler | filtra Nodes del Owner | filtra Nodes del Reseller |

Un mismo Reseller puede usar **ambos** (algunos clientes en el pool, otros en su
infra) — el `Plan`/`Subscription` indica de qué pool sale.

### Cuota del reseller mayorista

El Reseller mayorista tiene un **pool de cuota** (límite agregado que el Owner le
asigna: disco/cuentas/RAM totales). La suma de lo que reparte a sus clientes no
puede exceder su pool. Es un entitlement del Reseller, modelado igual que un
`SubscriptionEntitlement` pero a nivel tenant.

## Marca blanca (Brand)

Por `Tenant`:
- **Dominio del panel:** el Reseller apunta `panel.sumarca.com` (CNAME) → el panel
  resuelve el Tenant por `Host` y renderiza su Brand.
- **Tema + branding:** logo, colores, nombre, email de soporte, textos legales,
  locale. Los **temas** son intercambiables (ver doc 05; un tema puede ser ítem de
  marketplace).
- **Aislamiento de marca:** el cliente de un Reseller nunca ve "Paneli" ni
  "Bezenti" — ve la marca del Reseller. El Owner decide cuánto white-label permite
  (p. ej. "powered by" opcional).

**Theming** vive en `packages/ui`: tokens (colores/tipografía/radius) parametrizados
por Brand; el panel carga los tokens del Tenant en runtime.

## Pasarelas por tenant

Cada Tenant cobra con su(s) `PaymentGateway` (doc 03). El cliente de un Reseller
paga al **gateway del Reseller**; el Reseller paga al **gateway del Owner**.

## Métricas roll-up (lo que pediste: owner y resellers ven a sus clientes)

Dos familias de métricas, ambas agregadas por el árbol de tenants:

**Técnicas** (de `node_metrics`/`client_metrics` → por `Resource`/`Subscription`):
- por cliente: disco, BD, procesos, ancho de banda, uptime.
- por reseller: suma de sus clientes.
- por owner: suma global + por reseller + sus directos.

**De negocio** (de `Subscription`/`Invoice`):
- MRR, ingresos, suscripciones activas, churn, trials, pagos fallidos.
- el Reseller las ve para **sus** clientes (directos); el Owner para directos +
  cada Reseller + clientes de resellers (**indirectos**).

Implementación: agregaciones con `WHERE tenantId IN (subárbol del tenant actual)`.
El subárbol se resuelve con el `parentId` chain (cerrar transitividad con una
tabla `tenant_closure` si el árbol crece).

## Roles y permisos

| Rol | Alcance |
|---|---|
| `owner_admin` | todo el árbol |
| `reseller_admin` | su subárbol (sus clientes, planes, infra, branding, pasarela) |
| `staff` | acotado por permisos dentro de un tenant (soporte) |
| `customer` | solo sus propios Recursos |

Auth: `better-auth` con plugin de organizaciones/multi-tenant (`Membership` =
membresía en una org). Verificación de email + 2FA para admins/resellers.
