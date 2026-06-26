# 15 — Módulo Object Storage (panel de cliente)

> Recurso de Tipo `object-storage` (S3-compatible). Se ofrece como sitios/emails/
> dominios/vps. ADRs: **D-008** (el Tipo) + **D-013** (la operación). Fiel a
> `core/object-storage.ts`, `db/storage-items.ts`, `panel.ts`, `app.ts`.

## Qué es

Un espacio de almacenamiento de objetos **S3-compatible**. Sus items son **buckets**.
El cliente gestiona buckets desde el panel y sube/baja **objetos con su propia
herramienta** (aws-cli, SDK, rclone, Cyberduck) contra el `endpoint` — **el panel
no proxia los bytes** (principio: ultra liviano para la infra).

## Superficie (capacidad `BucketOps`)

| Operación | Qué hace |
|---|---|
| `info(ctx, ref)` | Datos de conexión S3: `endpoint`, `region`, `provider`. |
| `listBuckets(ctx, ref)` | Lista buckets (nombre, acceso, uso, fecha). |
| `createBucket(ctx, ref, {name, access?})` | Crea bucket (acceso `private` por defecto). |
| `setBucketAccess(ctx, ref, name, access)` | Cambia `private`⇄`public`. |
| `deleteBucket(ctx, ref, name)` | Elimina el bucket. |

`Bucket = { name, access: "private"|"public", region, sizeBytes, objects, createdAt }`.
`sizeBytes`/`objects` los reporta el driver real; el driver `db` los deja en 0.

Validación de nombre (`isValidBucketName`): reglas S3 DNS-safe (3-63, minúsculas/
números/guiones, sin puntos, ni empieza/termina en guion).

## Drivers (familia ManagementDriver-like)

- **`db:object-storage`** (día 1): metadatos del bucket en `resource_items`
  (kind `bucket`, name = nombre del bucket, data = `{access, region, sizeBytes,
  objects}`). Persistente entre isolates, sin backend real.
- **`managed:r2`** (default del catálogo), **`managed:s3`**, **`managed:b2`**:
  reales contra el proveedor (cuando se atache). El endpoint y las llamadas S3 las
  hace el driver.
- **`agent:minio`**: MinIO self-hosted en un Node.

`resolveObjectStorageManager(account)` elige `agent`/`managed` si el recurso tiene
Nodo/credencial; si no, `db:object-storage`.

## Panel

- `/panel/storage` — índice de espacios del alcance (+ "crear de ejemplo").
- `/panel/storage/:id?m=<submódulo>` — espacio seleccionado:
  - **Buckets** (`m=buckets`, default): tabla (nombre · acceso · objetos · tamaño ·
    fecha · borrar · alternar público/privado) + form crear (nombre + acceso).
  - **Claves de acceso** (`m=keys`): credenciales S3 (`accessKeyId` + `secret`).
    Crear genera el par y **muestra el secreto UNA sola vez** (se guarda cifrado en
    reposo con `crypto.ts`); listar muestra solo el `accessKeyId`; revocar elimina.
  - **Conexión (S3)** (`m=connect`): `endpoint` + region + provider, con nota de
    cómo conectarse (aws-cli/SDK) usando las claves de acceso.
- Nav principal: Inicio · Sitios · Emails · Dominios · VPS · **Storage**. Cuenta en
  el Inicio como un módulo más.

## Entitlements / cuota

Dimensiones del Tipo (`service-types.ts`): `buckets` (count), `storageGb` (GB),
`objects` (count). El plan de ejemplo siembra `{ buckets: 5, storageGb: 10 }`.

## Claves de acceso (capacidad `AccessKeyOps`) ✅

`listAccessKeys` (solo `accessKeyId`+fecha), `createAccessKey` (devuelve el secreto
una vez), `deleteAccessKey` (revoca). En `db:object-storage` se guardan en
`resource_items` kind `access-key` (name = `accessKeyId`, data = `{ secretEnc }`).
El **cifrado se inyecta** desde el worker (`dbObjectStorage(db, { encrypt })` con
`encryptSecret`/`SECRETS_KEY`), igual que el token de agente — el core/db no conoce
la clave. El secreto **nunca** se relista; solo se muestra al crearlo.

## Pendiente (siguientes slices)

- **Rotar** clave (crear nueva + revocar vieja en un paso) y **uso por clave**.
- **Uso real** (sizeBytes/objects) reportado por `managed:r2`/`agent:minio`.
- **CORS / lifecycle / versioning** por bucket (cuando haya backend real).
