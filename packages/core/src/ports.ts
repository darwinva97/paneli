/**
 * Puertos de plataforma (ports & adapters, docs/07).
 *
 * El core habla con estas interfaces; los adaptadores las implementan por
 * plataforma (Cloudflare / Vercel / VPS, Neon / Upstash / S3…). Quien instala
 * Paneli elige el adaptador en su config de despliegue. NADA de infra concreta
 * se importa en el core.
 */

/** Persistencia relacional. La implementa el adaptador Drizzle (pg | d1). */
export interface DatabasePort {
  /** Cliente Drizzle ya conectado; el tipo real lo fija el adaptador. */
  readonly client: unknown;
}

export interface CachePort {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds?: number): Promise<void>;
  del(key: string): Promise<void>;
  /** Lock simple para secciones críticas (provisioning, billing). */
  withLock<T>(key: string, ttlSeconds: number, fn: () => Promise<T>): Promise<T>;
}

export interface BlobPort {
  put(key: string, body: Uint8Array | ReadableStream, contentType?: string): Promise<void>;
  get(key: string): Promise<ReadableStream | null>;
  delete(key: string): Promise<void>;
  /** URL firmada temporal (descargas de backups, etc.). */
  signedUrl(key: string, expiresSeconds: number): Promise<string>;
}

export interface QueuePort {
  enqueue(job: string, payload: unknown, opts?: { delaySeconds?: number }): Promise<void>;
}

export interface MailerPort {
  send(msg: { to: string; subject: string; html: string; from?: string }): Promise<void>;
}

export interface CronPort {
  /** Registra un handler para un schedule cron (lo dispara el runtime). */
  schedule(name: string, cron: string, handler: () => Promise<void>): void;
}

/** Contenedor de todos los puertos, inyectado al core en el arranque. */
export interface Platform {
  db: DatabasePort;
  cache: CachePort;
  blob: BlobPort;
  queue: QueuePort;
  mailer: MailerPort;
  cron: CronPort;
}
