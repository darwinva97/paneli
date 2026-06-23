# 08 — Módulo "Sitios web" (loop de hosting compartido)

Spec del primer módulo del **panel de cliente** (clase cPanel/hPanel). La
referencia funcional externa es el hPanel de Hostinger (`docs/ref/hostinger.md` o
el adjunto del proyecto); aquí se traduce a la **vocabulario de Paneli** y se fija
el **alcance y el orden de construcción**.

> Aclaración: el panel de cliente (hPanel/cPanel) es la mitad que **gestiona lo
> que el cliente tiene contratado**. La otra mitad (owner/reseller, planes,
> facturación = lo de WHM) ya existe en Paneli. Este módulo abre la primera.

## Qué resuelve

Un **Recurso** de Tipo de Servicio `web` es una **cuenta de hosting** (la cuenta
del cliente en un Nodo, creada por el driver `agent:web`). Dentro de esa cuenta el
cliente **opera**: crea sitios, sube archivos, crea bases de datos, edita DNS y
gestiona SSL. El doc de Hostinger modela exactamente eso.

## Hueco arquitectónico que abre: superficie de **operaciones**

El modelo de drivers actual (`ServiceDriver`) solo cubre el **ciclo de vida** del
Recurso: `provision` / `deprovision` / `suspend` / `resume`. El loop de hosting es
**operar dentro** de un Recurso ya activo. Eso es una **4ª familia de driver**:

```
ComputeProvider   crea Nodos (VPS)
ManagedProvider   crea recursos por API (Neon/R2/…)
ServiceDriver     aprovisiona un ServiceType en un Nodo        ← ciclo de vida
ManagementDriver  OPERA sobre un Recurso activo (sitios, BD…)  ← NUEVO
AppDriver         instala apps del marketplace
Gateway           cobra
```

`ManagementDriver` se descompone en **capacidades por concern**, cada una opcional
(un driver implementa el subconjunto que soporta → divulgación progresiva en la UI):

| Capacidad | Submódulo hPanel | Operaciones | Destino UI |
|---|---|---|---|
| `SiteOps`     | Sitios / Subdominios | list/create/delete sitios | vista interna |
| `FileOps`     | Archivos | URL del gestor (deep-link) | herramienta externa |
| `DatabaseOps` | Bases de datos | list/create db+usuario, URL phpMyAdmin | interna + externa |
| `DnsOps`      | DNS / Editor de zonas | list/upsert/delete registros | vista interna técnica |
| `SslOps`      | Seguridad → SSL | emitir/estado (AutoSSL) | vista interna |

Convención: lo de tipo **resumen/configuración** se renderiza como vista interna;
lo de tipo **herramienta especializada** (file manager, phpMyAdmin) se entrega como
**deep-link a una app externa** (regla 8 del doc de referencia).

## IA del módulo (3 niveles, divulgación progresiva)

```
Nivel 1  Sidebar principal → "Sitios web"
Nivel 2  Índice del módulo → lista de cuentas web del alcance (Recursos `web`)
Nivel 3  Recurso elegido   → sidebar contextual de la cuenta:
           Panel · Sitios · Archivos · Bases de datos · DNS · Avanzado
```

La lista del Nivel 2 se **acota por scoping** (igual que las suscripciones):
owner ve su subárbol, reseller el suyo, cliente lo suyo (filtro por `customerId`
pendiente hasta el slice de invitaciones).

## Orden de construcción (slices; cada uno doc→tests→impl→CI)

1. **Slice 1 — Sitios** (este): superficie `ManagementDriver` + `SiteOps`, driver
   `agent:web` que la implementa, repos de Recursos con scoping, e IA del módulo en
   el panel (índice + contexto del recurso con sidebar contextual; pestaña **Sitios**
   funcional: listar/crear/borrar). Demo in-memory para que el panel sea clickeable
   en vivo sin Nodo real; el path `agent:web` queda codificado y testeado.
2. **Slice 2 — Bases de datos** (`DatabaseOps`): crear base+usuario, listar,
   deep-link a phpMyAdmin.
3. **Slice 3 — Archivos** (`FileOps`): pantalla intermedia de alcance + deep-link
   al gestor externo; Cuentas FTP.
4. **Slice 4 — DNS** (`DnsOps`): editor de zona (A/CNAME/MX/TXT/SPF/DKIM/DMARC).
5. **Slice 5 — SSL/Seguridad** (`SslOps`): AutoSSL + estado; escáner.
6. **Después:** WordPress (autoinstalador 1-click via `AppDriver`), Rendimiento,
   Avanzado (SSH/PHP/Cron/Git). Módulos hermanos **Dominios** (registrador),
   **Emails** y **VPS** son specs aparte (09/10/11).

## Mapa a entidades existentes

- Cuenta de hosting = `resources` con `serviceType="web"`, `driver="agent:web"`,
  `nodeId` → Nodo, `externalRef` → id de la cuenta en el agente.
- Sitio dentro de la cuenta = entidad operacional del agente (no tabla propia en el
  slice 1; vive tras `SiteOps` contra el agente). Persistir sitios como sub-recursos
  es una decisión diferible (DP-E).
- Cuota (sitios, disco, BW) = `subscription_entitlements` del Tipo `web`.

## Contrato del agente (endpoints que consume `agent:web` SiteOps)

```
GET    /clients/:ref/sites              → Website[]
POST   /clients/:ref/sites {domain,…}   → Website
DELETE /clients/:ref/sites/:siteId      → 204
```

(El agente Go de Bezenti ya provisiona la cuenta vía `POST /clients`; estos
endpoints de sitios se alinean con su modelo de apps Unit.)
