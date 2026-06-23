/**
 * Tipos de Servicio: el catálogo técnico de capacidades provisionables.
 * Es la pieza que hace los planes data-driven (ver docs/01, eje "QUÉ + CUÁNTO").
 *
 * Agregar un servicio nuevo = añadir una entrada aquí + implementar su driver
 * en packages/drivers. Los planes lo pueden incluir sin migración.
 */

export type ExecutionMode = "agent" | "managed";
export type Placement = "shared" | "dedicated" | "external";
export type Unit = "count" | "MB" | "GB" | "GB/month" | "seconds";

export interface QuotaDimension {
  /** Clave usada en los `limits` del entitlement, p.ej. "diskMb". */
  key: string;
  label: string;
  unit: Unit;
}

export type ServiceTypeKey =
  | "web"
  | "static"
  | "nodejs"
  | "python"
  | "email"
  | "db"
  | "db-postgres"
  | "object-storage"
  | "cache"
  | "edge-deploy"
  | "dns"
  | "vps";

export interface ServiceType {
  key: ServiceTypeKey;
  displayName: string;
  /** En qué modos puede proveerse (un driver concreto fija el modo real). */
  modes: ExecutionMode[];
  placement: Placement;
  /** Capability que debe tener el Node (solo modo agent). */
  requiresCapability?: string;
  /** Define el shape de los `limits` del entitlement. */
  quotaDimensions: QuotaDimension[];
  /** Drivers disponibles (id en packages/drivers). El 1º es el default. */
  drivers: string[];
}

const dim = (key: string, label: string, unit: Unit): QuotaDimension => ({ key, label, unit });

export const SERVICE_TYPES: Record<ServiceTypeKey, ServiceType> = {
  web: {
    key: "web",
    displayName: "Hosting Web (PHP)",
    modes: ["agent"],
    placement: "shared",
    requiresCapability: "web",
    quotaDimensions: [
      dim("sites", "Sitios", "count"),
      dim("diskMb", "Disco", "MB"),
      dim("phpProcs", "Procesos PHP", "count"),
      dim("bandwidthGb", "Ancho de banda", "GB/month"),
    ],
    drivers: ["agent:web"],
  },
  static: {
    key: "static",
    displayName: "Sitios estáticos",
    modes: ["agent", "managed"],
    placement: "shared",
    requiresCapability: "web",
    quotaDimensions: [dim("sites", "Sitios", "count"), dim("diskMb", "Disco", "MB")],
    drivers: ["agent:static", "managed:cf-pages"],
  },
  nodejs: {
    key: "nodejs",
    displayName: "Apps Node.js",
    modes: ["agent", "managed"],
    placement: "shared",
    requiresCapability: "nodejs",
    quotaDimensions: [
      dim("apps", "Apps", "count"),
      dim("memoryMb", "Memoria", "MB"),
      dim("diskMb", "Disco", "MB"),
    ],
    drivers: ["agent:nodejs", "managed:vercel"],
  },
  python: {
    key: "python",
    displayName: "Apps Python",
    modes: ["agent"],
    placement: "shared",
    requiresCapability: "python",
    quotaDimensions: [dim("apps", "Apps", "count"), dim("memoryMb", "Memoria", "MB")],
    drivers: ["agent:python"],
  },
  email: {
    key: "email",
    displayName: "Correo",
    modes: ["agent"],
    placement: "shared",
    requiresCapability: "email",
    quotaDimensions: [dim("mailboxes", "Buzones", "count"), dim("storageMb", "Almacenamiento", "MB")],
    drivers: ["agent:email"],
  },
  db: {
    key: "db",
    displayName: "Base de datos MySQL/MariaDB",
    modes: ["agent"],
    placement: "shared",
    requiresCapability: "db",
    quotaDimensions: [dim("databases", "Bases", "count"), dim("storageMb", "Almacenamiento", "MB")],
    drivers: ["agent:db"],
  },
  "db-postgres": {
    key: "db-postgres",
    displayName: "PostgreSQL",
    modes: ["agent", "managed"],
    placement: "shared",
    requiresCapability: "db",
    quotaDimensions: [dim("databases", "Bases", "count"), dim("storageMb", "Almacenamiento", "MB")],
    drivers: ["managed:neon", "managed:supabase", "agent:pg"],
  },
  "object-storage": {
    key: "object-storage",
    displayName: "Object Storage (S3)",
    modes: ["managed", "agent"],
    placement: "external",
    quotaDimensions: [
      dim("buckets", "Buckets", "count"),
      dim("storageGb", "Almacenamiento", "GB"),
      dim("objects", "Objetos", "count"),
    ],
    drivers: ["managed:r2", "managed:s3", "managed:b2", "agent:minio"],
  },
  cache: {
    key: "cache",
    displayName: "Cache Redis",
    modes: ["managed", "agent"],
    placement: "external",
    quotaDimensions: [dim("instances", "Instancias", "count"), dim("memoryMb", "Memoria", "MB")],
    drivers: ["managed:upstash", "agent:redis"],
  },
  "edge-deploy": {
    key: "edge-deploy",
    displayName: "Deploy edge/serverless",
    modes: ["managed"],
    placement: "external",
    quotaDimensions: [dim("projects", "Proyectos", "count")],
    drivers: ["managed:vercel", "managed:cf-workers"],
  },
  dns: {
    key: "dns",
    displayName: "DNS",
    modes: ["agent", "managed"],
    placement: "shared",
    requiresCapability: "dns",
    quotaDimensions: [dim("zones", "Zonas", "count")],
    drivers: ["agent:dns", "managed:cf-dns"],
  },
  vps: {
    key: "vps",
    displayName: "VPS",
    modes: ["agent"],
    placement: "dedicated",
    quotaDimensions: [
      dim("vcpu", "vCPU", "count"),
      dim("memoryMb", "Memoria", "MB"),
      dim("diskGb", "Disco", "GB"),
    ],
    drivers: ["provider:vps"],
  },
};

export function getServiceType(key: ServiceTypeKey): ServiceType {
  const st = SERVICE_TYPES[key];
  if (!st) throw new Error(`ServiceType desconocido: ${key}`);
  return st;
}

/** Modo de ejecución de un id de driver, p.ej. "managed:r2" → "managed". */
export function driverMode(driverId: string): ExecutionMode | "provider" {
  const prefix = driverId.split(":")[0];
  if (prefix === "agent") return "agent";
  if (prefix === "managed") return "managed";
  return "provider"; // provider:vps → crea un Node dedicado
}
