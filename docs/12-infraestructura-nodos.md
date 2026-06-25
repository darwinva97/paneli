# 12 — Infraestructura: Nodos (puente a producción real)

Vista de **owner/reseller** para registrar **Nodos** (servidores con el agente) y
**atacharlos a Recursos**. Es el puente entre el panel demo-persistente y el
aprovisionamiento real: al atachar un Nodo a un Recurso, `resolveManager` deja de
usar `db:*` y pasa a `agent:*` (que ya está escrito y testeado).

## Flujo

```
/panel/infra (solo owner/reseller)
  1. Registrar un nodo: nombre, región, agentUrl, agentToken, capacidades (web/email/db/dns)
  2. Ping: health-check a `${agentUrl}/health` con X-Agent-Token → online/offline
  3. Atachar nodo a un recurso (web/email): set resources.nodeId
       → getResourceOfType devuelve `agent:{agentUrl,agentToken}`
       → resolveManager usa agentWebManagement/agentEmailManagement (HTTP real)
```

## Modelo

- `nodes` (ya existía): tenantId, name, region, agentUrl, agentToken, status,
  lastHeartbeatAt. `nodeCapabilities` (nodeId, serviceType).
- Repos (`@paneli/db`): `createNode`, `listNodes`, `getNode`, `deleteNode`,
  `setNodeStatus`, `attachNode` (todos con scoping por subárbol).
- `pingNode` (worker): hace `fetch(agentUrl/health)` y persiste el estado.

## Qué necesita el agente (lado del usuario, repo Go)

Para que el path real funcione, el agente del Nodo debe exponer, además de
`/health`, los endpoints documentados por capacidad:
- web: `…/clients/:ref/sites|databases|ftp|dns|ssl|apps` (docs/08)
- email: `…/clients/:ref/mailboxes|forwarders|aliases` (docs/10)

Autenticación: cabecera `X-Agent-Token`.

## Estado

✅ Registrar/listar/ping/borrar Nodos + atachar a Recurso (web/email), con scoping,
verificado e2e. **Listo para conectar nodos reales**: basta registrar el Nodo con
el `agentUrl`+token del servidor y atacharlo; el panel pasa a operar contra el
agente. (El agente Go debe implementar los endpoints anteriores.)
