/**
 * Superficie de OPERACIONES sobre un Recurso activo (D-012, docs/08): la 4ª
 * familia de driver (`ManagementDriver`). Puertos PUROS — el core no conoce HTTP
 * ni el agente. Cada capacidad es opcional: un driver implementa el subconjunto
 * que soporta y la UI hace divulgación progresiva según `managementCapabilities`.
 */
import type { AgentContext } from "./drivers";

export interface Website {
  id: string;
  domain: string;
  /** wordpress | php | static | nodejs … (informativo para la UI). */
  kind?: string;
  ssl?: boolean;
  createdAt?: string;
}

export interface NewWebsite {
  domain: string;
  /** Carpeta raíz; si se omite, el driver decide (p.ej. public_html/<domain>). */
  docroot?: string;
}

/** Capacidad: sitios dentro de una cuenta de hosting (`web`). */
export interface SiteOps {
  listSites(ctx: AgentContext, accountRef: string): Promise<Website[]>;
  createSite(ctx: AgentContext, accountRef: string, input: NewWebsite): Promise<Website>;
  deleteSite(ctx: AgentContext, accountRef: string, siteId: string): Promise<void>;
}

export interface Database {
  name: string;
  user?: string;
  sizeMb?: number;
}

export interface NewDatabase {
  name: string;
  user: string;
  password: string;
}

/** Capacidad: bases de datos MySQL/MariaDB de la cuenta. */
export interface DatabaseOps {
  listDatabases(ctx: AgentContext, accountRef: string): Promise<Database[]>;
  createDatabase(ctx: AgentContext, accountRef: string, input: NewDatabase): Promise<Database>;
  deleteDatabase(ctx: AgentContext, accountRef: string, name: string): Promise<void>;
  /** Deep-link a phpMyAdmin (herramienta externa); "" si no aplica. */
  phpMyAdminUrl(ctx: AgentContext, accountRef: string): string;
}

/**
 * Un ManagementDriver expone las capacidades que implementa (las demás quedan
 * `undefined`). Las capacidades `files/dns/ssl` llegan en slices 3-5.
 */
export interface ManagementDriver {
  readonly id: string; // "agent:web"
  readonly serviceType: string; // "web"
  sites?: SiteOps;
  databases?: DatabaseOps;
}

/** Claves de capacidad conocidas (orden de slices del loop de hosting). */
export const MANAGEMENT_CAPABILITIES = ["sites", "files", "databases", "dns", "ssl"] as const;
export type ManagementCapability = (typeof MANAGEMENT_CAPABILITIES)[number];

/** Capacidades activas de un driver (para que la UI decida qué ofrecer). */
export function managementCapabilities(d: ManagementDriver): ManagementCapability[] {
  const bag = d as unknown as Record<string, unknown>;
  return MANAGEMENT_CAPABILITIES.filter((k) => bag[k] != null);
}

/**
 * Submódulos del sidebar contextual de una cuenta web (docs/08). `cap` enlaza a la
 * capacidad que lo habilita; `ready:false` = se muestra como "pronto" hasta su
 * slice; `external` = deep-link a herramienta especializada (file manager…).
 */
export interface WebSubmodule {
  key: string;
  label: string;
  cap?: ManagementCapability;
  external?: boolean;
  ready: boolean;
}

export const WEB_SUBMODULES: WebSubmodule[] = [
  { key: "panel", label: "Panel", ready: true },
  { key: "sites", label: "Sitios", cap: "sites", ready: true },
  { key: "databases", label: "Bases de datos", cap: "databases", ready: true },
  { key: "files", label: "Archivos", cap: "files", external: true, ready: false },
  { key: "dns", label: "DNS", cap: "dns", ready: false },
  { key: "advanced", label: "Avanzado", ready: false },
];
