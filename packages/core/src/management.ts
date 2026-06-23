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

export interface FtpAccount {
  username: string;
  homedir?: string;
}

export interface NewFtpAccount {
  username: string;
  password: string;
  homedir?: string;
}

/** Capacidad: archivos de la cuenta (gestor externo + cuentas FTP). */
export interface FileOps {
  /** Deep-link al gestor de archivos externo; "" si no aplica (sin Nodo). */
  fileManagerUrl(ctx: AgentContext, accountRef: string): string;
  listFtpAccounts(ctx: AgentContext, accountRef: string): Promise<FtpAccount[]>;
  createFtpAccount(ctx: AgentContext, accountRef: string, input: NewFtpAccount): Promise<FtpAccount>;
  deleteFtpAccount(ctx: AgentContext, accountRef: string, username: string): Promise<void>;
}

export interface DnsRecord {
  id: string;
  type: string; // A | AAAA | CNAME | MX | TXT | …
  name: string; // subdominio o "@"
  value: string;
  ttl: number;
  priority: number; // relevante para MX (0 en el resto)
}

export interface NewDnsRecord {
  type: string;
  name: string;
  value: string;
  ttl?: number;
  priority?: number;
}

/** Capacidad: editor de zona DNS de la cuenta. */
export interface DnsOps {
  listRecords(ctx: AgentContext, accountRef: string): Promise<DnsRecord[]>;
  createRecord(ctx: AgentContext, accountRef: string, input: NewDnsRecord): Promise<DnsRecord>;
  deleteRecord(ctx: AgentContext, accountRef: string, recordId: string): Promise<void>;
}

export interface SslCertificate {
  domain: string;
  active: boolean;
  issuer: string;
  expiresAt: string; // ISO o "" si no aplica
}

/** Capacidad: certificados TLS/SSL de la cuenta (AutoSSL). */
export interface SslOps {
  listCertificates(ctx: AgentContext, accountRef: string): Promise<SslCertificate[]>;
  issueCertificate(ctx: AgentContext, accountRef: string, domain: string): Promise<SslCertificate>;
}

/** Catálogo de apps instalables 1-click (autoinstalador, docs/08). */
export const APP_CATALOG: { key: string; name: string }[] = [
  { key: "wordpress", name: "WordPress" },
  { key: "woocommerce", name: "WooCommerce" },
  { key: "joomla", name: "Joomla" },
  { key: "prestashop", name: "PrestaShop" },
];

export interface InstalledApp {
  id: string;
  app: string; // key del catálogo
  domain: string;
  version: string;
  adminUrl: string; // deep-link al admin (p.ej. wp-admin); "" si no aplica
}

export interface NewApp {
  app: string;
  domain: string;
}

/** Capacidad: autoinstalador de aplicaciones (1-click). */
export interface AppOps {
  listInstalled(ctx: AgentContext, accountRef: string): Promise<InstalledApp[]>;
  install(ctx: AgentContext, accountRef: string, input: NewApp): Promise<InstalledApp>;
  uninstall(ctx: AgentContext, accountRef: string, id: string): Promise<void>;
}

/**
 * Un ManagementDriver expone las capacidades que implementa (las demás quedan
 * `undefined`). El loop de hosting compartido cierra con sites/databases/files/
 * dns/ssl; lo demás (WordPress 1-click, Avanzado) son módulos posteriores.
 */
export interface ManagementDriver {
  readonly id: string; // "agent:web"
  readonly serviceType: string; // "web"
  sites?: SiteOps;
  databases?: DatabaseOps;
  files?: FileOps;
  dns?: DnsOps;
  ssl?: SslOps;
  apps?: AppOps;
}

/** Claves de capacidad conocidas (orden de slices del loop de hosting). */
export const MANAGEMENT_CAPABILITIES = ["sites", "apps", "files", "databases", "dns", "ssl"] as const;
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
  { key: "apps", label: "Aplicaciones", cap: "apps", ready: true },
  { key: "databases", label: "Bases de datos", cap: "databases", ready: true },
  { key: "files", label: "Archivos", cap: "files", ready: true },
  { key: "dns", label: "DNS", cap: "dns", ready: true },
  { key: "ssl", label: "SSL", cap: "ssl", ready: true },
  { key: "advanced", label: "Avanzado", ready: false },
];
