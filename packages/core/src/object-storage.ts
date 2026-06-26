/**
 * Módulo Object Storage (panel de cliente, docs/15). Un Recurso de Tipo
 * `object-storage` = un espacio S3-compatible cuyos items son **buckets**.
 * Ultra liviano: el core/db solo guarda METADATOS del bucket (nombre, acceso,
 * uso); el driver real (`managed:r2`/`managed:s3`/`agent:minio`) hace las llamadas
 * S3. El cliente sube/baja objetos con su propia herramienta (aws-cli, SDK, rclone)
 * contra el endpoint — no proxiamos los datos por el panel.
 */
import type { AgentContext } from "./drivers";

export type BucketAccess = "private" | "public";

export interface Bucket {
  name: string;
  access: BucketAccess;
  region: string;
  /** Uso (lo reporta el driver real; 0 en el driver db). */
  sizeBytes: number;
  objects: number;
  createdAt: string;
}

export interface NewBucket {
  name: string;
  access?: BucketAccess; // default "private"
}

/** Datos de conexión S3-compatibles del espacio (informativos para el cliente). */
export interface StorageInfo {
  endpoint: string; // URL S3-compatible
  region: string;
  provider: string; // "r2" | "s3" | "b2" | "minio" | "demo"
}

/** Capacidad: gestión de buckets dentro de un espacio de object storage. */
export interface BucketOps {
  info(ctx: AgentContext, accountRef: string): Promise<StorageInfo>;
  listBuckets(ctx: AgentContext, accountRef: string): Promise<Bucket[]>;
  createBucket(ctx: AgentContext, accountRef: string, input: NewBucket): Promise<Bucket>;
  setBucketAccess(ctx: AgentContext, accountRef: string, name: string, access: BucketAccess): Promise<Bucket>;
  deleteBucket(ctx: AgentContext, accountRef: string, name: string): Promise<void>;
}

/** Una clave de acceso S3 listada (sin el secreto: nunca se vuelve a mostrar). */
export interface AccessKey {
  accessKeyId: string;
  createdAt: string;
}

/** Resultado de crear una clave: el `secretAccessKey` se entrega UNA sola vez. */
export interface NewAccessKey {
  accessKeyId: string;
  secretAccessKey: string;
  createdAt: string;
}

/** Capacidad: credenciales S3 del espacio (access key id + secret). El secreto se
 *  guarda cifrado en reposo y solo se muestra al crearlo. */
export interface AccessKeyOps {
  listAccessKeys(ctx: AgentContext, accountRef: string): Promise<AccessKey[]>;
  createAccessKey(ctx: AgentContext, accountRef: string): Promise<NewAccessKey>;
  deleteAccessKey(ctx: AgentContext, accountRef: string, accessKeyId: string): Promise<void>;
}

export interface ObjectStorageManager {
  readonly id: string; // "db:object-storage"
  readonly serviceType: string; // "object-storage"
  storage?: BucketOps;
  keys?: AccessKeyOps;
}

export interface StorageSubmodule {
  key: string;
  label: string;
  ready: boolean;
}

export const STORAGE_SUBMODULES: StorageSubmodule[] = [
  { key: "buckets", label: "Buckets", ready: true },
  { key: "keys", label: "Claves de acceso", ready: true },
  { key: "connect", label: "Conexión (S3)", ready: true },
];

/** Endpoint S3 determinista a partir del ref (sin backend real todavía). */
export function defaultStorageInfo(ref: string): StorageInfo {
  return { endpoint: `https://s3.paneli.app/${ref.slice(-12)}`, region: "auto", provider: "r2" };
}

/** Normaliza el acceso a un valor válido ("private" por defecto). */
export function normalizeAccess(value: unknown): BucketAccess {
  return value === "public" ? "public" : "private";
}

/**
 * Nombre de bucket válido (reglas S3 DNS-safe): 3-63 chars, minúsculas/números/
 * guiones, ni empieza/termina en guion, sin puntos (evita choques TLS con R2/S3).
 */
export function isValidBucketName(name: string): boolean {
  return /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(name);
}

/** Formatea bytes a una unidad legible (para la UI). */
export function formatBytes(bytes: number): string {
  if (bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const n = bytes / Math.pow(1024, i);
  // Enteros sin ".0"; bytes siempre redondeados; resto con 1 decimal.
  const s = i === 0 ? String(Math.round(n)) : Number.isInteger(n) ? String(n) : n.toFixed(1);
  return `${s} ${units[i]}`;
}
