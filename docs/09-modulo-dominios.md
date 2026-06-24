# 09 — Módulo "Dominios" (panel de cliente)

Tercer módulo raíz (tras Sitios web y Emails). Referencia: hPanel de Hostinger,
módulo 3. Un Recurso de Tipo `domain` = un dominio registrado
(`externalRef` = el nombre del dominio).

## Superficie: `DomainManager` (`core/domains.ts`)

| Capacidad | Submódulo | Notas | Estado |
|---|---|---|---|
| (vista)        | Resumen | datos del dominio | ✅ |
| `DnsOps`       | DNS | **reutiliza** el editor de zona de `management.ts` | ✅ |
| `ContactOps`   | Contactos | perfiles de registrante | ✅ |
| (pendiente)    | Transferencia | EPP/auth code, lock/unlock | ⏭️ |

Implementación: **`db:domain`** (`@paneli/db/domain-items.ts`) — contactos y DNS en
`resource_items` (kinds `contact`/`dns`, clave = nombre del dominio). El DNS reusa
`dbDnsOps` (exportado de `resource-items.ts`). No hay `agent:domain`: el
registro/transferencia real necesita un **registrador** (fuera de v1).

## Registro (simulado, globalmente único)

`registerDomain(db, tenant, user, domain)` modela que **un dominio tiene un solo
registrante**: si ya existe en otro tenant → `{ taken: true }` ("no disponible");
si es tuyo → idempotente; si no existe → lo crea en tu portafolio. Esto también
**aísla** los `resource_items` (la clave = dominio es única globalmente).

## IA del módulo

```
Nivel 1  Sidebar principal → "Dominios"
Nivel 2  /panel/domains → portafolio + "Registrar un dominio" (simulado)
Nivel 3  /panel/domains/:id?m=<submódulo> → Resumen · DNS · Contactos · Transferencia(pronto)
```

## Mapa a entidades

- Dominio = `resources` con `serviceType="domain"`, `driver="registrar:demo"`,
  `externalRef=<dominio>`.
- DNS y contactos = filas en `resource_items` (clave = `externalRef`).
- Cuando haya registrador real: un `RegistrarProvider` (familia ManagedProvider)
  reemplaza el registro simulado y sincroniza DNS/contactos.
