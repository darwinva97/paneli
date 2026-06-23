# 05 — Marketplace / Catálogo

Catálogo de software instalable sobre la infra ya alojada: open-source y privado,
gratis y de pago. Es tu "Softaculous++" + tienda de temas/complementos.

## Tipos de ítem (`CatalogItem`)

| type | Ejemplos | Cobro |
|---|---|---|
| `app` | WordPress, Joomla, Moodle, Magento, Ghost, n8n, Nextcloud | gratis o de pago |
| `theme` | temas del panel (marca blanca) o de WordPress | gratis o de pago |
| `addon` | recursos extra (alias de doc 03) | recurrente o único |

Cada ítem declara **qué Tipos de Servicio requiere** — así el catálogo solo ofrece
lo instalable según el plan del cliente:

```jsonc
{
  "type": "app", "key": "wordpress", "displayName": "WordPress",
  "requires": ["web", "db"],          // necesita esos entitlements activos
  "price": 0, "visibility": "public",
  "installDriver": "app:wordpress",   // receta que corre vía agente
  "version": "6.x", "vendor": "wordpress.org"
}
```

```jsonc
{
  "type": "app", "key": "n8n", "displayName": "n8n (automatización)",
  "requires": ["nodejs"], "price": 0, "installDriver": "app:n8n"
}
```

## Driver de instalación

Cada `installDriver` es una receta en `packages/drivers/apps`:
```
install(resource, params) → corre en el agente:
   descarga → configura (BD, .env/wp-config) → post-install (admin, SSL) → hooks
uninstall(resource)
upgrade(resource, version)
```

WordPress ya está implementado en Bezenti (instalador 1-clic). Se vuelve el primer
`app:` driver; el resto se añaden con la misma forma.

## Visibilidad y tenencia

| visibility | Quién lo ve |
|---|---|
| `public` | todos los clientes (catálogo global del Owner) |
| `reseller_private` | solo los clientes de ese Reseller (su catálogo curado) |
| `owner_private` | solo clientes directos del Owner |

Un Reseller puede **curar su catálogo** (activar/ocultar ítems, fijar su precio) y
**subir privados** (un tema/plugin propio que vende a sus clientes).

## Software privado / de pago

- **Gating por compra:** instalar un ítem de pago crea un `Addon`/`Invoice`; el
  driver solo corre tras `paid`.
- **Gating por entitlement:** algunos ítems requieren un servicio que el plan debe
  incluir (p. ej. `nodejs`).
- **Licencias:** ítems privados pueden traer clave/licencia (campo en el driver).
- **Revenue share:** `CatalogItem.revenueShare` reparte el cobro entre el Tenant
  vendedor y el vendor del software (para un marketplace real con terceros).

## Apps candidatas (por Tipo de Servicio)

| Requiere | Apps |
|---|---|
| `web`+`db` | WordPress, Joomla, Drupal, PrestaShop, Magento, Moodle |
| `nodejs` | n8n, Ghost, Strapi, Directus |
| `python` | (futuro) apps WSGI |
| `static` | sitios estáticos / plantillas |
| `db` | phpMyAdmin / pgAdmin (herramientas) |

## Relación con los otros docs

- Un ítem de pago = un `Addon`/`Invoice` (doc 03).
- Solo se ofrece si el `SubscriptionEntitlement` cubre los `requires` (doc 01).
- El driver corre en el `Node` del `Resource` (doc 02).
- Catálogo curado y precios = por `Tenant` (doc 04).
