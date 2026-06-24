# 11 — Módulo "VPS" (panel de cliente)

Cuarto módulo raíz. Referencia: hPanel de Hostinger, módulo 5. Un Recurso de Tipo
`vps` = **una instancia** (máquina). A diferencia de los otros módulos, no es una
lista de items sino **una instancia con estado** (energía, OS, specs) + acciones.

## Superficie: `VpsManager` (`core/vps.ts`)

| Capacidad | Submódulo | Operaciones | Estado |
|---|---|---|---|
| `VpsOps` | Resumen | `get` (specs + energía) + acciones `setPower` (start/stop/reboot) | ✅ |
| `VpsOps` | OS y plantillas | `reinstall(os)` (catálogo `VPS_TEMPLATES`) | ✅ |
| (vista)  | Acceso | comando SSH (`ssh root@<ip>`) | ✅ |
| (pendiente) | Backups / Firewall / terminal | | ⏭️ |

Implementación: **`db:vps`** (`@paneli/db/vps-items.ts`) — el estado de la instancia
vive en una fila de `resource_items` (kind `vps`, name `self`, `onConflictDoUpdate`).
`get` devuelve `defaultVpsInstance(ref)` (determinista, IP/hostname simulados) si aún
no hay estado. **No hay `agent:vps`/provider real**: el aprovisionamiento de una VPS
necesita un **ComputeProvider** (hypervisor/cloud) — fuera de v1 (simulado).

## IA del módulo

```
Nivel 1  Sidebar principal → "VPS"
Nivel 2  /panel/vps → listado de instancias (o "crear VPS de ejemplo")
Nivel 3  /panel/vps/:id?m=<submódulo> → Resumen · OS y plantillas · Acceso · Backups(pronto) · Firewall(pronto)
```

## Mapa a entidades

- Instancia = `resources` con `serviceType="vps"`, `driver="provider:vps"`,
  `externalRef="vps-<tenant>"`.
- Estado (energía/OS/specs) = 1 fila en `resource_items` (kind `vps`).
- Cuando haya `ComputeProvider`: crea la máquina real (Nodo dedicado) y el agente
  corre en ella; `VpsOps` pasa a operar vía el provider/agente.
