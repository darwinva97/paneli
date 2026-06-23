# 07 — Portabilidad de la plataforma (dónde corre Paneli)

Dos cosas distintas que comparten filosofía (ports & adapters):

- **Lo que Paneli OFRECE** a clientes (doc 02): VPS, S3, Postgres, Redis… vía
  Provider drivers.
- **Dónde corre Paneli MISMO** (este doc): el control plane, su DB, su cache, su
  storage deben poder vivir en Cloudflare, Vercel, una VPS, Neon, Supabase,
  Upstash, etc. — a elección de quien instala el software.

Bonito efecto: **los mismos adaptadores managed sirven para ambos**. Neon es tanto
un backing de Paneli como un servicio que Paneli revende.

## Principio: hexagonal (ports & adapters)

El núcleo (`packages/core`) **no conoce** la infraestructura. Habla con
**puertos** (interfaces); los **adaptadores** los implementan por plataforma. Un
archivo de config elige qué adaptador se usa al desplegar.

```
            ┌──────────────── packages/core (dominio puro) ────────────────┐
            │  no importa nada de CF/Vercel/Neon. Solo interfaces (puertos) │
            └───────┬─────────┬──────────┬──────────┬──────────┬───────────┘
   PUERTOS:     Database     Cache      Blob      Queue     Mailer      Runtime
   ADAPTERS:  d1 │ pg-neon  cf-kv │    r2 │ s3   cf-queue  resend │   workers │
              pg-supabase   upstash    b2 │minio  │ qstash  ses│smtp  node-vps │ vercel
```

## Puertos del control plane

| Puerto | Qué abstrae | Adaptadores |
|---|---|---|
| **Database** | persistencia relacional | **Postgres** (Neon / Supabase / VPS) · Cloudflare D1 (sqlite) |
| **Cache/KV** | sesiones, rate-limit, locks | Upstash Redis · Cloudflare KV · Redis en VPS |
| **Blob/Object** | backups, uploads del panel | Cloudflare R2 · AWS S3 · Backblaze B2 · MinIO |
| **Queue** | jobs async (provisioning, billing, dunning) | Cloudflare Queues · Upstash QStash · BullMQ (VPS) |
| **Mailer** | email transaccional (verificación, facturas) | Resend · AWS SES · SMTP |
| **Cron** | tareas programadas (renovaciones, métricas) | CF Cron Triggers · Vercel Cron · node-cron (VPS) |
| **Runtime** | el HTTP del API | Workers · Vercel (Node) · Node/Bun en VPS |

## Decisión recomendada: Postgres-first

Para la **máxima portabilidad** que pediste (Neon/Supabase/VPS/Vercel), el DB
primario debe ser **Postgres** (Drizzle `pg-core`):

- Corre en Neon, Supabase, o Postgres en una VPS — sin cambiar schema.
- En Cloudflare Workers se accede vía Hyperdrive o driver HTTP (Neon serverless).
- D1 (sqlite) queda como adaptador **opcional** para quien quiera 100% Cloudflare,
  pero no es el primario (sqlite ≠ portable a Neon/Supabase).

> Esto **resuelve la decisión de dialecto** para empezar `packages/db`: Postgres.

## Runtime agnóstico

El API se escribe con **Hono** (corre igual en Workers, Vercel y Node) y toda
dependencia de plataforma entra por los puertos de arriba. Así el mismo código
despliega en:

| Target | DB | Cache | Blob | Notas |
|---|---|---|---|---|
| **Cloudflare** | D1 o Neon (Hyperdrive) | KV | R2 | serverless, edge |
| **Vercel** | Neon/Supabase | Upstash | S3/R2 | serverless Node |
| **VPS (Node/Bun)** | Postgres local/Neon | Redis local | MinIO/S3 | todo en una caja |

## Config de despliegue

Un `paneli.config` (env + JSON) declara qué adaptador usa cada puerto:

```jsonc
{
  "runtime": "node",                  // workers | vercel | node
  "database": { "driver": "pg", "url": "$DATABASE_URL" },   // Neon/Supabase/VPS
  "cache":    { "driver": "upstash", "url": "$UPSTASH_URL" },
  "blob":     { "driver": "s3", "endpoint": "$S3_ENDPOINT", "bucket": "paneli" },
  "queue":    { "driver": "bullmq" },
  "mailer":   { "driver": "smtp", "url": "$SMTP_URL" }
}
```

Quien instala Paneli elige su stack sin tocar código. Es lo que hace que
"cualquiera pueda montar su propio Hostinger" en la infra que ya tenga.

## Qué cambia respecto a Bezenti

Bezenti está acoplado a Cloudflare (D1 + Workers + R2 + KV). Paneli mete esos
accesos detrás de puertos y añade adaptadores Postgres/Upstash/S3/SMTP/Node. El
agente Go no se toca (ya es portable: corre en cualquier VPS Linux).
