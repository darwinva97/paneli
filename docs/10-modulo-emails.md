# 10 — Módulo "Emails" (panel de cliente)

Segundo módulo raíz del panel de cliente (tras Sitios web). Referencia funcional:
hPanel de Hostinger, módulo 4. Un Recurso de Tipo `email` = **servicio de correo de
un dominio**. Mismo enfoque que `web` (D-012) pero con su propia superficie.

## Superficie: `EmailManager` (paralelo a `ManagementDriver`)

`core/email.ts` define un `EmailManager` con capacidades por concern (todas
opcionales → divulgación progresiva en la UI):

| Capacidad | Submódulo | Operaciones | Estado |
|---|---|---|---|
| `MailboxOps`   | Buzones | list/create/delete (clave = dirección) | ✅ slice 1 |
| `ForwarderOps` | Reenviadores | list/create/delete (clave = origen) | ✅ slice 1 |
| `AliasOps`     | Alias | list/create/delete (clave = alias) | ✅ slice 1 |
| (pendiente)    | Catch-all | activar/destino | ⏭️ |
| (pendiente)    | Registros | MX/SPF/DKIM/DMARC (cruza con DNS) | ⏭️ |

3 implementaciones, como en `web`:
- **`agent:email`** (`@paneli/drivers/services/email-management.ts`): real, contra el
  agente del Nodo (endpoints `/clients/:ref/mailboxes|forwarders|aliases`).
- **`db:email`** (`@paneli/db/email-items.ts`): persistente en `resource_items`
  (kinds `mailbox`/`forwarder`/`alias`), fiable entre isolates, sin Nodo.
- inline en tests para las rutas.

El worker elige con `resolveEmailManager` (agente si el Recurso tiene Nodo, si no
`db:email`).

## IA del módulo

```
Nivel 1  Sidebar principal → "Emails"
Nivel 2  /panel/emails → lista de servicios de correo del alcance (Recursos `email`)
Nivel 3  /panel/emails/:id?m=<submódulo> → sidebar contextual:
           Buzones · Reenviadores · Alias · Catch-all(pronto) · Registros(pronto)
```

Botón "servicio de correo de ejemplo" (`POST /panel/emails/sample`,
`ensureSampleEmailAccount`, idempotente) para explorar sin Nodo real.

## Mapa a entidades

- Servicio de correo = `resources` con `serviceType="email"`, `driver="agent:email"`,
  `externalRef="mail-<tenant>"`.
- Buzones/reenviadores/alias = filas en `resource_items` (clave = externalRef).
- Cuota de buzones = `subscription_entitlements` del Tipo `email` (a cablear).

## Contrato del agente (cuando haya Nodo)

```
GET/POST    /clients/:ref/mailboxes        DELETE /clients/:ref/mailboxes/:address
GET/POST    /clients/:ref/forwarders       DELETE /clients/:ref/forwarders/:from
GET/POST    /clients/:ref/aliases          DELETE /clients/:ref/aliases/:alias
```
