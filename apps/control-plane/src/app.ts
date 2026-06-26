/**
 * App del control plane (Hono, runtime-agnóstico: Workers/Vercel/Node).
 * Factory con inyección de dependencias para poder testear en memoria sin DB ni
 * auth reales. El wiring real (DB Postgres, sesión better-auth, árbol desde DB)
 * se hace en el entrypoint del runtime (Fase 2/3).
 */
import { Hono, type Context } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import {
  TenantTree, type ManagementDriver, type Website, type Database, type FtpAccount,
  type DnsRecord, type SslCertificate, type InstalledApp, type AgentContext,
  type EmailManager, type Mailbox, type Forwarder, type EmailAlias,
  type DomainManager, type ContactProfile, type VpsManager, type VpsInstance,
  type VpsBackup, type FirewallRule, type SshKey, defaultVpsInstance,
  type ObjectStorageManager, type Bucket, type StorageInfo, type AccessKey, type NewAccessKey, defaultStorageInfo,
  buildCapacityTable, normalizeAssumptions, DEFAULT_PROFILES, CATALOG_AS_OF,
} from "@paneli/core";
import { assertAccess, scopeTenantIds, ForbiddenError } from "./scope";
import { resolveLocale, type Locale } from "./i18n";
import type { Actor } from "./context";
import {
  loginView, dashboardView, sitesIndexView, siteContextView,
  emailsIndexView, emailContextView, domainsIndexView, domainContextView,
  vpsIndexView, vpsContextView, storageIndexView, storageContextView,
  infraView, capacityView, plansView, invoicesView, teamView, brandView, layout, esc,
} from "./panel";

export interface SubscriptionRow {
  id: string;
  tenantId: string;
}

/** Cuenta de hosting (`web` Resource) listada en el módulo Sitios web. */
export interface WebAccount {
  id: string;
  label: string;
  status: string;
}

/** Nodo de infraestructura (servidor con el agente) en la vista de owner. */
export interface InfraNode {
  id: string;
  name: string;
  region: string | null;
  agentUrl: string | null;
  status: string;
  capabilities: string[];
}

export interface PlanView {
  id: string;
  name: string;
  price: number;
  currency: string;
  billingCycle: string;
  entitlements: { serviceType: string; limits: Record<string, number> }[];
}

export interface InvoiceView {
  id: string;
  amount: number;
  currency: string;
  status: string;
  subscriptionId: string | null;
}

/** Comprobante pendiente para la cola de revisión del admin (D-015). */
export interface ProofView {
  id: string;
  invoiceId: string;
  amount: number;
  currency: string;
  mime: string;
  note: string | null;
  createdAt: string;
}

/** Cuenta + contexto para operar (externalRef + agente del Nodo, si lo tiene). */
export interface WebAccountCtx extends WebAccount {
  externalRef: string;
  agent: AgentContext | null;
}

/** Repositorio de datos (lo implementa el adaptador Postgres en el wiring real). */
export interface Repo {
  listSubscriptions(tenantIds: string[]): Promise<SubscriptionRow[]>;
  /** Recursos `web` del alcance (módulo Sitios web). */
  listWebResources?(tenantIds: string[]): Promise<WebAccount[]>;
  /** Un recurso `web` por id, acotado al alcance (null si fuera de alcance). */
  getWebResource?(resourceId: string, tenantIds: string[]): Promise<WebAccountCtx | null>;
  /** Recursos `email` del alcance (módulo Emails). */
  listEmailResources?(tenantIds: string[]): Promise<WebAccount[]>;
  getEmailResource?(resourceId: string, tenantIds: string[]): Promise<WebAccountCtx | null>;
  /** Recursos `domain` del alcance (módulo Dominios). */
  listDomainResources?(tenantIds: string[]): Promise<WebAccount[]>;
  getDomainResource?(resourceId: string, tenantIds: string[]): Promise<WebAccountCtx | null>;
  /** Recursos `vps` del alcance (módulo VPS). */
  listVpsResources?(tenantIds: string[]): Promise<WebAccount[]>;
  getVpsResource?(resourceId: string, tenantIds: string[]): Promise<WebAccountCtx | null>;
  /** Recursos `object-storage` del alcance (módulo Object Storage). */
  listObjectStorageResources?(tenantIds: string[]): Promise<WebAccount[]>;
  getObjectStorageResource?(resourceId: string, tenantIds: string[]): Promise<WebAccountCtx | null>;
}

export interface AppDeps {
  version: string;
  /** Árbol de tenants (en real: construido/cacheado desde la DB). */
  getTree: () => Promise<TenantTree>;
  /** Actor de la petición (en real: sesión better-auth). */
  getActor: (req: Request) => Actor | null;
  repo: Repo;
  brandName?: string;
  /** Siembra datos demo para el panel (opcional). */
  seedDemo?: () => Promise<boolean>;
  /** Actor derivado de la sesión (better-auth → membresía). */
  getSessionActor?: (req: Request) => Promise<Actor | null>;
  /** Elige el ManagementDriver de una cuenta (agente real si tiene Nodo, demo si no). */
  resolveManager?: (account: WebAccountCtx) => ManagementDriver;
  /** Crea (idempotente) una cuenta de hosting de ejemplo bajo el tenant. */
  ensureSampleWebAccount?: (tenantId: string, userId: string) => Promise<string>;
  /** Cuota de sitios (uso/límite) de una cuenta web, según su entitlement. */
  siteQuota?: (resourceId: string, externalRef: string) => Promise<{ used: number; limit: number | null }>;
  /** Cuota genérica de cualquier ítem (entitlement del plan + uso): bases, buzones,
   *  buckets… Aplica el límite del plan en todos los módulos. */
  itemQuota?: (
    resourceId: string,
    externalRef: string,
    serviceType: string,
    kind: string,
    dimension: string,
  ) => Promise<{ used: number; limit: number | null }>;
  /** Elige el EmailManager de un servicio de correo (agente real si tiene Nodo). */
  resolveEmailManager?: (account: WebAccountCtx) => EmailManager;
  /** Crea (idempotente) un servicio de correo de ejemplo bajo el tenant. */
  ensureSampleEmailAccount?: (tenantId: string, userId: string) => Promise<string>;
  /** Elige el DomainManager de un dominio. */
  resolveDomainManager?: (account: WebAccountCtx) => DomainManager;
  /** Registra (simulado) un dominio en el portafolio del tenant. */
  registerDomain?: (tenantId: string, userId: string, domain: string) => Promise<{ id: string; taken: boolean }>;
  /** Elige el VpsManager de una instancia. */
  resolveVpsManager?: (account: WebAccountCtx) => VpsManager;
  /** Crea (idempotente) una instancia VPS de ejemplo bajo el tenant. */
  ensureSampleVps?: (tenantId: string, userId: string) => Promise<string>;
  /** Elige el ObjectStorageManager de un espacio. */
  resolveObjectStorageManager?: (account: WebAccountCtx) => ObjectStorageManager;
  /** Crea (idempotente) un espacio de object storage de ejemplo bajo el tenant. */
  ensureSampleObjectStorage?: (tenantId: string, userId: string) => Promise<string>;
  // ── Infraestructura (owner/reseller): Nodos con el agente ──
  listNodes?: (tenantIds: string[]) => Promise<InfraNode[]>;
  createNode?: (input: {
    tenantId: string;
    name: string;
    region?: string;
    agentUrl: string;
    agentToken: string;
    capabilities: string[];
  }) => Promise<string>;
  deleteNode?: (nodeId: string, tenantIds: string[]) => Promise<void>;
  /** Atacha un Nodo a un Recurso (activa el path agent:*). Devuelve si tuvo efecto. */
  attachNode?: (resourceId: string, nodeId: string, tenantIds: string[]) => Promise<boolean>;
  /** Comprueba la salud del agente del Nodo y devuelve el nuevo estado. */
  pingNode?: (nodeId: string, tenantIds: string[]) => Promise<string>;
  // ── Comercial: planes, alta (manual), facturas ──
  listPlans?: (tenantIds: string[]) => Promise<PlanView[]>;
  createPlan?: (input: {
    tenantId: string;
    name: string;
    price: number;
    currency?: string;
    billingCycle?: string;
    entitlements: { serviceType: string; limits: Record<string, number> }[];
  }) => Promise<string>;
  subscribePlan?: (input: { sellerTenantId: string; customerId: string; planId: string }) => Promise<{ subscriptionId: string; invoiceId: string }>;
  listInvoices?: (tenantIds: string[], customerId?: string) => Promise<InvoiceView[]>;
  payInvoice?: (invoiceId: string, tenantIds: string[]) => Promise<boolean>;
  // ── Transferencia con comprobante + revisión manual (D-015) ──
  /** Sube el archivo del comprobante (a R2) y registra el comprobante pendiente. */
  uploadProof?: (input: {
    invoiceId: string; tenantIds: string[]; bytes: Uint8Array; mime: string; sizeBytes: number; note?: string;
  }) => Promise<boolean>;
  /** Ids de factura con comprobante pendiente (para marcar "en revisión"). */
  pendingProofInvoiceIds?: (tenantIds: string[]) => Promise<string[]>;
  /** Cola de comprobantes por revisar (admin). */
  listPendingProofs?: (tenantIds: string[]) => Promise<ProofView[]>;
  /** Bytes + mime del archivo del comprobante (para servirlo, scoped). */
  getProofFile?: (proofId: string, tenantIds: string[]) => Promise<{ bytes: Uint8Array; mime: string } | null>;
  /** Aprueba (paga+aprovisiona) o rechaza un comprobante (admin). */
  reviewProof?: (proofId: string, tenantIds: string[], decision: "approve" | "reject", reviewerId?: string) => Promise<boolean>;
  /** Avisa al cliente del resultado (email; no-op sin credenciales de mailer). */
  notifyProofResult?: (input: { proofId: string; tenantIds: string[]; decision: "approve" | "reject" }) => Promise<void>;
  /** Facturas con un comprobante rechazado (para mostrar "reintenta"). */
  rejectedProofInvoiceIds?: (tenantIds: string[]) => Promise<string[]>;
  /** Datos bancarios del tenant (a qué cuenta transferir): leer / guardar. */
  getPaymentInstructions?: (tenantId: string) => Promise<string | null>;
  upsertPaymentInstructions?: (tenantId: string, body: string) => Promise<void>;
  // ── Equipo: invitaciones de clientes y resellers ──
  listMemberships?: (tenantIds: string[]) => Promise<{ email: string; role: string; tenantId: string }[]>;
  listInvitations?: (tenantIds: string[]) => Promise<{ email: string; role: string; tenantId: string; used: boolean }[]>;
  inviteCustomer?: (sellerTenantId: string, email: string) => Promise<string>;
  inviteReseller?: (parentTenantId: string, name: string, email: string) => Promise<string>;
  // ── White-label: marca por tenant (+ dominio y diseño, D-014) ──
  resolveBrand?: (tenantId: string) => Promise<BrandInfo | null>;
  /** Resuelve la marca por el dominio del panel (Host) → login branded pre-sesión. */
  resolveBrandByDomain?: (host: string) => Promise<BrandInfo | null>;
  upsertBrand?: (input: {
    tenantId: string;
    displayName: string;
    supportEmail?: string;
    locale?: string;
    panelDomain?: string;
    logoUrl?: string;
    primaryColor?: string;
  }) => Promise<void>;
}

/** Marca resuelta (nombre + idioma + diseño) para una petición. */
export interface BrandInfo {
  displayName: string;
  locale: string;
  supportEmail: string | null;
  panelDomain?: string | null;
  logoUrl?: string | null;
  primaryColor?: string | null;
}

const EMPTY_AGENT: AgentContext = { agentUrl: "", agentToken: "" };

/** Solo deja pasar un color hex válido (evita inyección en el `<style>`). */
const safeColor = (v: string | undefined): string | null => (v && /^#[0-9a-fA-F]{3,8}$/.test(v) ? v : null);

type PanelVars = { brandName?: string; brandLocale?: string; brandLogo?: string; brandColor?: string };
type PanelCtx = Context<{ Variables: PanelVars }>;

export function createApp(deps: AppDeps) {
  const app = new Hono<{ Variables: PanelVars }>();

  app.get("/health", (c) => c.json({ status: "ok", version: deps.version }));

  // Demo de ruta con scoping: lista suscripciones de un tenant y su subárbol,
  // exigiendo que el actor pueda acceder a ese tenant.
  app.get("/tenants/:id/subscriptions", async (c) => {
    const actor = deps.getActor(c.req.raw);
    if (!actor) return c.json({ error: "unauthenticated" }, 401);

    const target = c.req.param("id");
    const tree = await deps.getTree();
    try {
      assertAccess(tree, actor.tenantId, target);
    } catch (err) {
      if (err instanceof ForbiddenError) return c.json({ error: "forbidden" }, 403);
      throw err;
    }

    const subs = await deps.repo.listSubscriptions(scopeTenantIds(tree, target));
    return c.json({ subscriptions: subs });
  });

  // ── Panel (frontend server-rendered; auth con better-auth/sesión) ───────────
  // White-label: la marca del tenant (si la hay) reemplaza a "Paneli".
  const brand = (c: PanelCtx) => c.get("brandName") ?? deps.brandName ?? "Paneli";
  // Idioma por petición: ?lang= (cookie) → idioma de la marca del tenant → "es".
  const localeOf = (c: PanelCtx): Locale => {
    const q = c.req.query("lang");
    const loc = resolveLocale({
      query: q ?? null,
      cookie: getCookie(c, "lang") ?? null,
      brand: c.get("brandLocale") ?? null,
    });
    if (q) setCookie(c, "lang", loc, { path: "/", maxAge: 31536000 });
    return loc;
  };
  // CSRF: rechaza POST al panel cuyo Origin no coincida con el host (defensa en
  // profundidad junto a la cookie SameSite de la sesión). Sin Origin (no-navegador)
  // se permite. No aplica a /api/auth/* (better-auth gestiona el suyo).
  app.use(async (c, next) => {
    if (c.req.method === "POST" && c.req.path.startsWith("/panel")) {
      const origin = c.req.header("origin");
      if (origin) {
        try {
          if (new URL(origin).host !== new URL(c.req.url).host) {
            return c.text("CSRF: origen no permitido", 403);
          }
        } catch {
          return c.text("CSRF: origen inválido", 403);
        }
      }
    }
    await next();
  });
  // White-label (D-014): resuelve la marca por el DOMINIO del panel (Host) — sirve
  // el login branded antes de identificarse — y si no, por el tenant del actor.
  // Luego inyecta el diseño (color + logo) en la respuesta HTML del panel.
  const applyBrand = (c: PanelCtx, b: BrandInfo): void => {
    if (b.displayName) c.set("brandName", b.displayName);
    if (b.locale) c.set("brandLocale", b.locale);
    if (b.logoUrl) c.set("brandLogo", b.logoUrl);
    if (b.primaryColor) c.set("brandColor", b.primaryColor);
  };
  app.use(async (c, next) => {
    const isPanel = c.req.path === "/panel" || c.req.path.startsWith("/panel/");
    if (isPanel) {
      const host = c.req.header("host") ?? (() => { try { return new URL(c.req.url).host; } catch { return ""; } })();
      let resolved: BrandInfo | null = null;
      if (deps.resolveBrandByDomain && host) resolved = await deps.resolveBrandByDomain(host).catch(() => null);
      if (!resolved && deps.resolveBrand) {
        const actor = deps.getSessionActor
          ? await deps.getSessionActor(c.req.raw).catch(() => null)
          : deps.getActor(c.req.raw);
        if (actor) resolved = await deps.resolveBrand(actor.tenantId).catch(() => null);
      }
      if (resolved) applyBrand(c, resolved);
    }
    await next();
    // Inyección del diseño: color de marca (var CSS) + logo en la cabecera.
    const color = safeColor(c.get("brandColor"));
    const logo = c.get("brandLogo");
    if ((color || logo) && (c.res.headers.get("content-type") ?? "").includes("text/html")) {
      let html = await c.res.text();
      if (color) html = html.replace("</head>", `<style>:root{--brand:${color}}</style></head>`);
      if (logo) {
        const safe = esc(logo);
        html = html.replace(
          /<span class="brand">([^<]*)<\/span>/,
          (_m, name) => `<span class="brand"><img src="${safe}" alt="${name}" style="height:22px;display:inline-block;vertical-align:middle"></span>`,
        );
      }
      const headers = new Headers(c.res.headers);
      headers.delete("content-length");
      c.res = new Response(html, { status: c.res.status, headers });
    }
  });

  app.get("/panel/login", (c) => c.html(loginView(brand(c), localeOf(c))));

  app.get("/panel/seed", async (c) => {
    if (!deps.seedDemo) return c.text("seed no disponible", 404);
    const seeded = await deps.seedDemo();
    return c.html(
      layout(
        "Seed",
        brand(c),
        `<h1>Datos demo</h1><p class="muted">${seeded ? "Sembrados ✅" : "Ya existían"}.</p><p><a href="/panel/login">Ir al login →</a></p>`,
      ),
    );
  });

  app.get("/panel", async (c) => {
    const actor = deps.getSessionActor ? await deps.getSessionActor(c.req.raw) : null;
    if (!actor) return c.redirect("/panel/login");

    const tree = await deps.getTree();
    const scope = tree.subtree(actor.tenantId);
    let subscriptions: { id: string; tenantId: string }[] = [];
    try {
      subscriptions = await deps.repo.listSubscriptions(scope);
    } catch {
      // id de tenant inválido o DB vacía: dashboard sin suscripciones
    }
    // Conteos por módulo (resumen del Inicio); 0 si el repo no expone el método.
    const countOf = async (fn?: (ids: string[]) => Promise<unknown[]>): Promise<number> => {
      if (!fn) return 0;
      try {
        return (await fn(scope)).length;
      } catch {
        return 0;
      }
    };
    const [sites, emails, domains, vps, storage] = await Promise.all([
      countOf(deps.repo.listWebResources),
      countOf(deps.repo.listEmailResources),
      countOf(deps.repo.listDomainResources),
      countOf(deps.repo.listVpsResources),
      countOf(deps.repo.listObjectStorageResources),
    ]);
    return c.html(
      dashboardView({
        brandName: brand(c),
        role: actor.role,
        tenantId: actor.tenantId,
        counts: { sites, emails, domains, vps, storage },
        scopeTenants: scope,
        subscriptions,
        locale: localeOf(c),
      }),
    );
  });

  // ── Módulo "Sitios web" (panel de cliente; docs/08, D-012) ──────────────────
  const actorOf = async (req: Request): Promise<Actor | null> =>
    deps.getSessionActor ? await deps.getSessionActor(req) : deps.getActor(req);
  const accountInScope = async (req: Request, id: string): Promise<WebAccountCtx | null> => {
    const actor = await actorOf(req);
    if (!actor || !deps.repo.getWebResource) return null;
    const tree = await deps.getTree();
    return deps.repo.getWebResource(id, tree.subtree(actor.tenantId));
  };

  // Cuota del plan (genérica): uso/límite y si está al tope (para bloquear el alta).
  const quotaOf = async (
    a: WebAccountCtx, serviceType: string, kind: string, dim: string,
  ): Promise<{ used: number; limit: number | null } | undefined> => {
    if (!deps.itemQuota) return undefined;
    try {
      return await deps.itemQuota(a.id, a.externalRef, serviceType, kind, dim);
    } catch {
      return undefined;
    }
  };
  const quotaBlocked = (q?: { used: number; limit: number | null }): boolean =>
    !!(q && q.limit !== null && q.used >= q.limit);

  // Nivel 2: índice — cuentas de hosting del alcance.
  app.get("/panel/sites", async (c) => {
    const actor = await actorOf(c.req.raw);
    if (!actor) return c.redirect("/panel/login");
    if (!deps.repo.listWebResources) return c.notFound();
    const tree = await deps.getTree();
    let accounts: WebAccount[] = [];
    try {
      accounts = await deps.repo.listWebResources(tree.subtree(actor.tenantId));
    } catch {
      // DB vacía / tenant inválido → índice vacío
    }
    return c.html(
      sitesIndexView({ brandName: brand(c), role: actor.role, tenantId: actor.tenantId, accounts, locale: localeOf(c) }),
    );
  });

  // Onboarding: crea una cuenta de hosting de ejemplo bajo el tenant del actor.
  app.post("/panel/sites/sample", async (c) => {
    const actor = await actorOf(c.req.raw);
    if (!actor) return c.redirect("/panel/login");
    if (deps.ensureSampleWebAccount) {
      try {
        await deps.ensureSampleWebAccount(actor.tenantId, actor.userId);
      } catch {
        // si falla, vuelve al índice (sin cuenta nueva)
      }
    }
    return c.redirect("/panel/sites");
  });

  // Nivel 3: contexto del recurso (submódulo activo vía ?m=).
  app.get("/panel/sites/:id", async (c) => {
    if (!(await actorOf(c.req.raw))) return c.redirect("/panel/login");
    const account = await accountInScope(c.req.raw, c.req.param("id"));
    if (!account) return c.notFound();
    const active = c.req.query("m") ?? "sites";
    const mgr = deps.resolveManager?.(account);
    const ctx = account.agent ?? EMPTY_AGENT;
    let sites: Website[] = [];
    let databases: Database[] = [];
    let phpMyAdminUrl = "";
    let ftpAccounts: FtpAccount[] = [];
    let fileManagerUrl = "";
    let dnsRecords: DnsRecord[] = [];
    let sslCertificates: SslCertificate[] = [];
    let apps: InstalledApp[] = [];
    let siteQuota: { used: number; limit: number | null } | undefined;
    let dbQuota: { used: number; limit: number | null } | undefined;
    try {
      if (active === "sites" && mgr?.sites) {
        sites = await mgr.sites.listSites(ctx, account.externalRef);
        if (deps.siteQuota) siteQuota = await deps.siteQuota(account.id, account.externalRef);
      }
      if (active === "apps" && mgr?.apps) apps = await mgr.apps.listInstalled(ctx, account.externalRef);
      if (active === "databases" && mgr?.databases) {
        databases = await mgr.databases.listDatabases(ctx, account.externalRef);
        phpMyAdminUrl = mgr.databases.phpMyAdminUrl(ctx, account.externalRef);
        dbQuota = await quotaOf(account, "web", "database", "databases");
      }
      if (active === "files" && mgr?.files) {
        ftpAccounts = await mgr.files.listFtpAccounts(ctx, account.externalRef);
        fileManagerUrl = mgr.files.fileManagerUrl(ctx, account.externalRef);
      }
      if (active === "dns" && mgr?.dns) dnsRecords = await mgr.dns.listRecords(ctx, account.externalRef);
      if (active === "ssl" && mgr?.ssl) sslCertificates = await mgr.ssl.listCertificates(ctx, account.externalRef);
    } catch {
      // sin Nodo/agente todavía o error → contenido vacío
    }
    return c.html(
      siteContextView({
        brandName: brand(c), account, active, sites, databases, phpMyAdminUrl,
        ftpAccounts, fileManagerUrl, dnsRecords, sslCertificates, apps,
        ...(siteQuota ? { siteQuota } : {}),
        ...(dbQuota ? { dbQuota } : {}),
      }),
    );
  });

  // Crear sitio dentro de la cuenta.
  app.post("/panel/sites/:id/sites", async (c) => {
    if (!(await actorOf(c.req.raw))) return c.redirect("/panel/login");
    const account = await accountInScope(c.req.raw, c.req.param("id"));
    if (!account) return c.notFound();
    const ops = deps.resolveManager?.(account)?.sites;
    const domain = String((await c.req.parseBody())["domain"] ?? "").trim();
    if (ops && domain) {
      // Cuota del plan: no crear si se alcanzó el límite de sitios.
      let blocked = false;
      if (deps.siteQuota) {
        try {
          const q = await deps.siteQuota(account.id, account.externalRef);
          blocked = q.limit !== null && q.used >= q.limit;
        } catch {
          // sin cuota → no bloquea
        }
      }
      if (!blocked) {
        try {
          await ops.createSite(account.agent ?? EMPTY_AGENT, account.externalRef, { domain });
        } catch {
          // error del agente → se refleja al recargar (sin sitio nuevo)
        }
      }
    }
    return c.redirect(`/panel/sites/${account.id}`);
  });

  // Borrar sitio.
  app.post("/panel/sites/:id/sites/:siteId/delete", async (c) => {
    if (!(await actorOf(c.req.raw))) return c.redirect("/panel/login");
    const account = await accountInScope(c.req.raw, c.req.param("id"));
    if (!account) return c.notFound();
    const ops = deps.resolveManager?.(account)?.sites;
    if (ops) {
      try {
        await ops.deleteSite(account.agent ?? EMPTY_AGENT, account.externalRef, c.req.param("siteId"));
      } catch {
        // error del agente → la lista no cambia
      }
    }
    return c.redirect(`/panel/sites/${account.id}`);
  });

  // Crear base de datos.
  app.post("/panel/sites/:id/databases", async (c) => {
    if (!(await actorOf(c.req.raw))) return c.redirect("/panel/login");
    const account = await accountInScope(c.req.raw, c.req.param("id"));
    if (!account) return c.notFound();
    const ops = deps.resolveManager?.(account)?.databases;
    const f = await c.req.parseBody();
    const name = String(f["name"] ?? "").trim();
    const user = String(f["user"] ?? "").trim();
    const password = String(f["password"] ?? "");
    if (ops && name && user && !quotaBlocked(await quotaOf(account, "web", "database", "databases"))) {
      try {
        await ops.createDatabase(account.agent ?? EMPTY_AGENT, account.externalRef, { name, user, password });
      } catch {
        // error del agente → la lista no cambia
      }
    }
    return c.redirect(`/panel/sites/${account.id}?m=databases`);
  });

  // Borrar base de datos.
  app.post("/panel/sites/:id/databases/:name/delete", async (c) => {
    if (!(await actorOf(c.req.raw))) return c.redirect("/panel/login");
    const account = await accountInScope(c.req.raw, c.req.param("id"));
    if (!account) return c.notFound();
    const ops = deps.resolveManager?.(account)?.databases;
    if (ops) {
      try {
        await ops.deleteDatabase(account.agent ?? EMPTY_AGENT, account.externalRef, c.req.param("name"));
      } catch {
        // error del agente → la lista no cambia
      }
    }
    return c.redirect(`/panel/sites/${account.id}?m=databases`);
  });

  // Crear cuenta FTP.
  app.post("/panel/sites/:id/ftp", async (c) => {
    if (!(await actorOf(c.req.raw))) return c.redirect("/panel/login");
    const account = await accountInScope(c.req.raw, c.req.param("id"));
    if (!account) return c.notFound();
    const ops = deps.resolveManager?.(account)?.files;
    const f = await c.req.parseBody();
    const username = String(f["username"] ?? "").trim();
    const password = String(f["password"] ?? "");
    const homedir = String(f["homedir"] ?? "").trim();
    if (ops && username) {
      try {
        await ops.createFtpAccount(account.agent ?? EMPTY_AGENT, account.externalRef, {
          username,
          password,
          ...(homedir ? { homedir } : {}),
        });
      } catch {
        // error del agente → la lista no cambia
      }
    }
    return c.redirect(`/panel/sites/${account.id}?m=files`);
  });

  // Borrar cuenta FTP.
  app.post("/panel/sites/:id/ftp/:username/delete", async (c) => {
    if (!(await actorOf(c.req.raw))) return c.redirect("/panel/login");
    const account = await accountInScope(c.req.raw, c.req.param("id"));
    if (!account) return c.notFound();
    const ops = deps.resolveManager?.(account)?.files;
    if (ops) {
      try {
        await ops.deleteFtpAccount(account.agent ?? EMPTY_AGENT, account.externalRef, c.req.param("username"));
      } catch {
        // error del agente → la lista no cambia
      }
    }
    return c.redirect(`/panel/sites/${account.id}?m=files`);
  });

  // Crear registro DNS.
  app.post("/panel/sites/:id/dns", async (c) => {
    if (!(await actorOf(c.req.raw))) return c.redirect("/panel/login");
    const account = await accountInScope(c.req.raw, c.req.param("id"));
    if (!account) return c.notFound();
    const ops = deps.resolveManager?.(account)?.dns;
    const f = await c.req.parseBody();
    const type = String(f["type"] ?? "").trim();
    const name = String(f["name"] ?? "").trim();
    const value = String(f["value"] ?? "").trim();
    const ttl = Number(f["ttl"] ?? 3600) || 3600;
    const priority = Number(f["priority"] ?? 0) || 0;
    if (ops && type && name && value) {
      try {
        await ops.createRecord(account.agent ?? EMPTY_AGENT, account.externalRef, { type, name, value, ttl, priority });
      } catch {
        // error del agente → la lista no cambia
      }
    }
    return c.redirect(`/panel/sites/${account.id}?m=dns`);
  });

  // Borrar registro DNS.
  app.post("/panel/sites/:id/dns/:recordId/delete", async (c) => {
    if (!(await actorOf(c.req.raw))) return c.redirect("/panel/login");
    const account = await accountInScope(c.req.raw, c.req.param("id"));
    if (!account) return c.notFound();
    const ops = deps.resolveManager?.(account)?.dns;
    if (ops) {
      try {
        await ops.deleteRecord(account.agent ?? EMPTY_AGENT, account.externalRef, c.req.param("recordId"));
      } catch {
        // error del agente → la lista no cambia
      }
    }
    return c.redirect(`/panel/sites/${account.id}?m=dns`);
  });

  // Emitir certificado SSL (AutoSSL).
  app.post("/panel/sites/:id/ssl", async (c) => {
    if (!(await actorOf(c.req.raw))) return c.redirect("/panel/login");
    const account = await accountInScope(c.req.raw, c.req.param("id"));
    if (!account) return c.notFound();
    const ops = deps.resolveManager?.(account)?.ssl;
    const domain = String((await c.req.parseBody())["domain"] ?? "").trim();
    if (ops && domain) {
      try {
        await ops.issueCertificate(account.agent ?? EMPTY_AGENT, account.externalRef, domain);
      } catch {
        // error del agente → la lista no cambia
      }
    }
    return c.redirect(`/panel/sites/${account.id}?m=ssl`);
  });

  // Instalar app 1-click (autoinstalador).
  app.post("/panel/sites/:id/apps", async (c) => {
    if (!(await actorOf(c.req.raw))) return c.redirect("/panel/login");
    const account = await accountInScope(c.req.raw, c.req.param("id"));
    if (!account) return c.notFound();
    const ops = deps.resolveManager?.(account)?.apps;
    const f = await c.req.parseBody();
    const app_ = String(f["app"] ?? "").trim();
    const domain = String(f["domain"] ?? "").trim();
    if (ops && app_ && domain) {
      try {
        await ops.install(account.agent ?? EMPTY_AGENT, account.externalRef, { app: app_, domain });
      } catch {
        // error del agente → la lista no cambia
      }
    }
    return c.redirect(`/panel/sites/${account.id}?m=apps`);
  });

  // Desinstalar app.
  app.post("/panel/sites/:id/apps/:appId/uninstall", async (c) => {
    if (!(await actorOf(c.req.raw))) return c.redirect("/panel/login");
    const account = await accountInScope(c.req.raw, c.req.param("id"));
    if (!account) return c.notFound();
    const ops = deps.resolveManager?.(account)?.apps;
    if (ops) {
      try {
        await ops.uninstall(account.agent ?? EMPTY_AGENT, account.externalRef, c.req.param("appId"));
      } catch {
        // error del agente → la lista no cambia
      }
    }
    return c.redirect(`/panel/sites/${account.id}?m=apps`);
  });

  // ── Módulo "Emails" (panel de cliente) ──────────────────────────────────────
  const emailInScope = async (req: Request, id: string): Promise<WebAccountCtx | null> => {
    const actor = await actorOf(req);
    if (!actor || !deps.repo.getEmailResource) return null;
    const tree = await deps.getTree();
    return deps.repo.getEmailResource(id, tree.subtree(actor.tenantId));
  };
  const emailOps = (account: WebAccountCtx) => deps.resolveEmailManager?.(account);
  const emailCtx = (account: WebAccountCtx) => account.agent ?? EMPTY_AGENT;

  app.get("/panel/emails", async (c) => {
    const actor = await actorOf(c.req.raw);
    if (!actor) return c.redirect("/panel/login");
    if (!deps.repo.listEmailResources) return c.notFound();
    const tree = await deps.getTree();
    let accounts: WebAccount[] = [];
    try {
      accounts = await deps.repo.listEmailResources(tree.subtree(actor.tenantId));
    } catch {
      // DB vacía → índice vacío
    }
    return c.html(
      emailsIndexView({ brandName: brand(c), role: actor.role, tenantId: actor.tenantId, accounts, locale: localeOf(c) }),
    );
  });

  app.post("/panel/emails/sample", async (c) => {
    const actor = await actorOf(c.req.raw);
    if (!actor) return c.redirect("/panel/login");
    if (deps.ensureSampleEmailAccount) {
      try {
        await deps.ensureSampleEmailAccount(actor.tenantId, actor.userId);
      } catch {
        // vuelve al índice sin crear
      }
    }
    return c.redirect("/panel/emails");
  });

  app.get("/panel/emails/:id", async (c) => {
    if (!(await actorOf(c.req.raw))) return c.redirect("/panel/login");
    const account = await emailInScope(c.req.raw, c.req.param("id"));
    if (!account) return c.notFound();
    const active = c.req.query("m") ?? "mailboxes";
    const mgr = emailOps(account);
    const ctx = emailCtx(account);
    let mailboxes: Mailbox[] = [];
    let forwarders: Forwarder[] = [];
    let aliases: EmailAlias[] = [];
    let mailboxQuota: { used: number; limit: number | null } | undefined;
    try {
      if (active === "mailboxes" && mgr?.mailboxes) {
        mailboxes = await mgr.mailboxes.list(ctx, account.externalRef);
        mailboxQuota = await quotaOf(account, "email", "mailbox", "mailboxes");
      }
      if (active === "forwarders" && mgr?.forwarders) forwarders = await mgr.forwarders.list(ctx, account.externalRef);
      if (active === "aliases" && mgr?.aliases) aliases = await mgr.aliases.list(ctx, account.externalRef);
    } catch {
      // sin Nodo/agente o error → contenido vacío
    }
    return c.html(
      emailContextView({ brandName: brand(c), account, active, mailboxes, forwarders, aliases, ...(mailboxQuota ? { mailboxQuota } : {}) }),
    );
  });

  app.post("/panel/emails/:id/mailboxes", async (c) => {
    if (!(await actorOf(c.req.raw))) return c.redirect("/panel/login");
    const account = await emailInScope(c.req.raw, c.req.param("id"));
    if (!account) return c.notFound();
    const ops = emailOps(account)?.mailboxes;
    const f = await c.req.parseBody();
    const address = String(f["address"] ?? "").trim();
    const password = String(f["password"] ?? "");
    if (ops && address && !quotaBlocked(await quotaOf(account, "email", "mailbox", "mailboxes"))) {
      try {
        await ops.create(emailCtx(account), account.externalRef, { address, password });
      } catch {
        /* error del agente */
      }
    }
    return c.redirect(`/panel/emails/${account.id}?m=mailboxes`);
  });

  app.post("/panel/emails/:id/mailboxes/:address/delete", async (c) => {
    if (!(await actorOf(c.req.raw))) return c.redirect("/panel/login");
    const account = await emailInScope(c.req.raw, c.req.param("id"));
    if (!account) return c.notFound();
    const ops = emailOps(account)?.mailboxes;
    if (ops) {
      try {
        await ops.delete(emailCtx(account), account.externalRef, c.req.param("address"));
      } catch {
        /* noop */
      }
    }
    return c.redirect(`/panel/emails/${account.id}?m=mailboxes`);
  });

  app.post("/panel/emails/:id/forwarders", async (c) => {
    if (!(await actorOf(c.req.raw))) return c.redirect("/panel/login");
    const account = await emailInScope(c.req.raw, c.req.param("id"));
    if (!account) return c.notFound();
    const ops = emailOps(account)?.forwarders;
    const f = await c.req.parseBody();
    const from = String(f["from"] ?? "").trim();
    const to = String(f["to"] ?? "").trim();
    if (ops && from && to) {
      try {
        await ops.create(emailCtx(account), account.externalRef, { from, to });
      } catch {
        /* noop */
      }
    }
    return c.redirect(`/panel/emails/${account.id}?m=forwarders`);
  });

  app.post("/panel/emails/:id/forwarders/:from/delete", async (c) => {
    if (!(await actorOf(c.req.raw))) return c.redirect("/panel/login");
    const account = await emailInScope(c.req.raw, c.req.param("id"));
    if (!account) return c.notFound();
    const ops = emailOps(account)?.forwarders;
    if (ops) {
      try {
        await ops.delete(emailCtx(account), account.externalRef, c.req.param("from"));
      } catch {
        /* noop */
      }
    }
    return c.redirect(`/panel/emails/${account.id}?m=forwarders`);
  });

  app.post("/panel/emails/:id/aliases", async (c) => {
    if (!(await actorOf(c.req.raw))) return c.redirect("/panel/login");
    const account = await emailInScope(c.req.raw, c.req.param("id"));
    if (!account) return c.notFound();
    const ops = emailOps(account)?.aliases;
    const f = await c.req.parseBody();
    const alias = String(f["alias"] ?? "").trim();
    const target = String(f["target"] ?? "").trim();
    if (ops && alias && target) {
      try {
        await ops.create(emailCtx(account), account.externalRef, { alias, target });
      } catch {
        /* noop */
      }
    }
    return c.redirect(`/panel/emails/${account.id}?m=aliases`);
  });

  app.post("/panel/emails/:id/aliases/:alias/delete", async (c) => {
    if (!(await actorOf(c.req.raw))) return c.redirect("/panel/login");
    const account = await emailInScope(c.req.raw, c.req.param("id"));
    if (!account) return c.notFound();
    const ops = emailOps(account)?.aliases;
    if (ops) {
      try {
        await ops.delete(emailCtx(account), account.externalRef, c.req.param("alias"));
      } catch {
        /* noop */
      }
    }
    return c.redirect(`/panel/emails/${account.id}?m=aliases`);
  });

  // ── Módulo "Dominios" (panel de cliente) ────────────────────────────────────
  const domainInScope = async (req: Request, id: string): Promise<WebAccountCtx | null> => {
    const actor = await actorOf(req);
    if (!actor || !deps.repo.getDomainResource) return null;
    const tree = await deps.getTree();
    return deps.repo.getDomainResource(id, tree.subtree(actor.tenantId));
  };
  const domCtx = (account: WebAccountCtx) => account.agent ?? EMPTY_AGENT;

  app.get("/panel/domains", async (c) => {
    const actor = await actorOf(c.req.raw);
    if (!actor) return c.redirect("/panel/login");
    if (!deps.repo.listDomainResources) return c.notFound();
    const tree = await deps.getTree();
    let accounts: WebAccount[] = [];
    try {
      accounts = await deps.repo.listDomainResources(tree.subtree(actor.tenantId));
    } catch {
      // DB vacía → portafolio vacío
    }
    const message = c.req.query("msg");
    return c.html(
      domainsIndexView({
        brandName: brand(c),
        role: actor.role,
        tenantId: actor.tenantId,
        accounts,
        locale: localeOf(c),
        ...(message ? { message } : {}),
      }),
    );
  });

  app.post("/panel/domains/register", async (c) => {
    const actor = await actorOf(c.req.raw);
    if (!actor) return c.redirect("/panel/login");
    const domain = String((await c.req.parseBody())["domain"] ?? "").trim().toLowerCase();
    if (deps.registerDomain && domain) {
      try {
        const r = await deps.registerDomain(actor.tenantId, actor.userId, domain);
        if (r.taken) {
          return c.redirect(`/panel/domains?msg=${encodeURIComponent(`El dominio ${domain} no está disponible.`)}`);
        }
        return c.redirect(`/panel/domains/${r.id}`);
      } catch {
        /* noop */
      }
    }
    return c.redirect("/panel/domains");
  });

  app.get("/panel/domains/:id", async (c) => {
    if (!(await actorOf(c.req.raw))) return c.redirect("/panel/login");
    const account = await domainInScope(c.req.raw, c.req.param("id"));
    if (!account) return c.notFound();
    const active = c.req.query("m") ?? "overview";
    const mgr = deps.resolveDomainManager?.(account);
    const ctx = domCtx(account);
    let dnsRecords: DnsRecord[] = [];
    let contacts: ContactProfile[] = [];
    try {
      if (active === "dns" && mgr?.dns) dnsRecords = await mgr.dns.listRecords(ctx, account.externalRef);
      if (active === "contacts" && mgr?.contacts) contacts = await mgr.contacts.list(ctx, account.externalRef);
    } catch {
      // sin datos
    }
    return c.html(domainContextView({ brandName: brand(c), account, active, dnsRecords, contacts }));
  });

  app.post("/panel/domains/:id/dns", async (c) => {
    if (!(await actorOf(c.req.raw))) return c.redirect("/panel/login");
    const account = await domainInScope(c.req.raw, c.req.param("id"));
    if (!account) return c.notFound();
    const ops = deps.resolveDomainManager?.(account)?.dns;
    const f = await c.req.parseBody();
    const type = String(f["type"] ?? "").trim();
    const name = String(f["name"] ?? "").trim();
    const value = String(f["value"] ?? "").trim();
    const ttl = Number(f["ttl"] ?? 3600) || 3600;
    const priority = Number(f["priority"] ?? 0) || 0;
    if (ops && type && name && value) {
      try {
        await ops.createRecord(domCtx(account), account.externalRef, { type, name, value, ttl, priority });
      } catch {
        /* noop */
      }
    }
    return c.redirect(`/panel/domains/${account.id}?m=dns`);
  });

  app.post("/panel/domains/:id/dns/:recordId/delete", async (c) => {
    if (!(await actorOf(c.req.raw))) return c.redirect("/panel/login");
    const account = await domainInScope(c.req.raw, c.req.param("id"));
    if (!account) return c.notFound();
    const ops = deps.resolveDomainManager?.(account)?.dns;
    if (ops) {
      try {
        await ops.deleteRecord(domCtx(account), account.externalRef, c.req.param("recordId"));
      } catch {
        /* noop */
      }
    }
    return c.redirect(`/panel/domains/${account.id}?m=dns`);
  });

  app.post("/panel/domains/:id/contacts", async (c) => {
    if (!(await actorOf(c.req.raw))) return c.redirect("/panel/login");
    const account = await domainInScope(c.req.raw, c.req.param("id"));
    if (!account) return c.notFound();
    const ops = deps.resolveDomainManager?.(account)?.contacts;
    const f = await c.req.parseBody();
    const name = String(f["name"] ?? "").trim();
    const email = String(f["email"] ?? "").trim();
    const phone = String(f["phone"] ?? "").trim();
    if (ops && name && email) {
      try {
        await ops.create(domCtx(account), account.externalRef, { name, email, ...(phone ? { phone } : {}) });
      } catch {
        /* noop */
      }
    }
    return c.redirect(`/panel/domains/${account.id}?m=contacts`);
  });

  app.post("/panel/domains/:id/contacts/:name/delete", async (c) => {
    if (!(await actorOf(c.req.raw))) return c.redirect("/panel/login");
    const account = await domainInScope(c.req.raw, c.req.param("id"));
    if (!account) return c.notFound();
    const ops = deps.resolveDomainManager?.(account)?.contacts;
    if (ops) {
      try {
        await ops.delete(domCtx(account), account.externalRef, c.req.param("name"));
      } catch {
        /* noop */
      }
    }
    return c.redirect(`/panel/domains/${account.id}?m=contacts`);
  });

  // ── Módulo "VPS" (panel de cliente) ─────────────────────────────────────────
  const vpsInScope = async (req: Request, id: string): Promise<WebAccountCtx | null> => {
    const actor = await actorOf(req);
    if (!actor || !deps.repo.getVpsResource) return null;
    const tree = await deps.getTree();
    return deps.repo.getVpsResource(id, tree.subtree(actor.tenantId));
  };
  const vpsCtxOf = (account: WebAccountCtx) => account.agent ?? EMPTY_AGENT;

  app.get("/panel/vps", async (c) => {
    const actor = await actorOf(c.req.raw);
    if (!actor) return c.redirect("/panel/login");
    if (!deps.repo.listVpsResources) return c.notFound();
    const tree = await deps.getTree();
    let accounts: WebAccount[] = [];
    try {
      accounts = await deps.repo.listVpsResources(tree.subtree(actor.tenantId));
    } catch {
      // DB vacía → sin instancias
    }
    return c.html(
      vpsIndexView({ brandName: brand(c), role: actor.role, tenantId: actor.tenantId, accounts, locale: localeOf(c) }),
    );
  });

  app.post("/panel/vps/sample", async (c) => {
    const actor = await actorOf(c.req.raw);
    if (!actor) return c.redirect("/panel/login");
    if (deps.ensureSampleVps) {
      try {
        await deps.ensureSampleVps(actor.tenantId, actor.userId);
      } catch {
        // vuelve al índice sin crear
      }
    }
    return c.redirect("/panel/vps");
  });

  app.get("/panel/vps/:id", async (c) => {
    if (!(await actorOf(c.req.raw))) return c.redirect("/panel/login");
    const account = await vpsInScope(c.req.raw, c.req.param("id"));
    if (!account) return c.notFound();
    const active = c.req.query("m") ?? "overview";
    const mgr = deps.resolveVpsManager?.(account);
    const ctx = vpsCtxOf(account);
    let instance: VpsInstance = defaultVpsInstance(account.externalRef);
    let backups: VpsBackup[] = [];
    let firewall: FirewallRule[] = [];
    let sshKeys: SshKey[] = [];
    try {
      if (mgr?.vps) {
        instance = await mgr.vps.get(ctx, account.externalRef);
        if (active === "backups") backups = await mgr.vps.listBackups(ctx, account.externalRef);
        if (active === "firewall") firewall = await mgr.vps.listFirewall(ctx, account.externalRef);
        if (active === "access") sshKeys = await mgr.vps.listSshKeys(ctx, account.externalRef);
      }
    } catch {
      // sin datos → instancia por defecto
    }
    return c.html(vpsContextView({ brandName: brand(c), account, active, instance, backups, firewall, sshKeys }));
  });

  app.post("/panel/vps/:id/ssh-keys", async (c) => {
    if (!(await actorOf(c.req.raw))) return c.redirect("/panel/login");
    const account = await vpsInScope(c.req.raw, c.req.param("id"));
    if (!account) return c.notFound();
    const ops = deps.resolveVpsManager?.(account)?.vps;
    const f = await c.req.parseBody();
    const name = String(f["name"] ?? "").trim();
    const publicKey = String(f["publicKey"] ?? "").trim();
    if (ops && name && publicKey) {
      try {
        await ops.addSshKey(vpsCtxOf(account), account.externalRef, { name, publicKey });
      } catch {
        /* noop */
      }
    }
    return c.redirect(`/panel/vps/${account.id}?m=access`);
  });

  app.post("/panel/vps/:id/ssh-keys/:keyId/delete", async (c) => {
    if (!(await actorOf(c.req.raw))) return c.redirect("/panel/login");
    const account = await vpsInScope(c.req.raw, c.req.param("id"));
    if (!account) return c.notFound();
    const ops = deps.resolveVpsManager?.(account)?.vps;
    if (ops) {
      try {
        await ops.deleteSshKey(vpsCtxOf(account), account.externalRef, c.req.param("keyId"));
      } catch {
        /* noop */
      }
    }
    return c.redirect(`/panel/vps/${account.id}?m=access`);
  });

  app.post("/panel/vps/:id/backups", async (c) => {
    if (!(await actorOf(c.req.raw))) return c.redirect("/panel/login");
    const account = await vpsInScope(c.req.raw, c.req.param("id"));
    if (!account) return c.notFound();
    const ops = deps.resolveVpsManager?.(account)?.vps;
    const note = String((await c.req.parseBody())["note"] ?? "").trim();
    if (ops) {
      try {
        await ops.createBackup(vpsCtxOf(account), account.externalRef, note);
      } catch {
        /* noop */
      }
    }
    return c.redirect(`/panel/vps/${account.id}?m=backups`);
  });

  app.post("/panel/vps/:id/firewall", async (c) => {
    if (!(await actorOf(c.req.raw))) return c.redirect("/panel/login");
    const account = await vpsInScope(c.req.raw, c.req.param("id"));
    if (!account) return c.notFound();
    const ops = deps.resolveVpsManager?.(account)?.vps;
    const f = await c.req.parseBody();
    const port = String(f["port"] ?? "").trim();
    const action = String(f["action"] ?? "allow").trim();
    const source = String(f["source"] ?? "").trim();
    if (ops && port) {
      try {
        await ops.addFirewallRule(vpsCtxOf(account), account.externalRef, { port, action, ...(source ? { source } : {}) });
      } catch {
        /* noop */
      }
    }
    return c.redirect(`/panel/vps/${account.id}?m=firewall`);
  });

  app.post("/panel/vps/:id/firewall/:ruleId/delete", async (c) => {
    if (!(await actorOf(c.req.raw))) return c.redirect("/panel/login");
    const account = await vpsInScope(c.req.raw, c.req.param("id"));
    if (!account) return c.notFound();
    const ops = deps.resolveVpsManager?.(account)?.vps;
    if (ops) {
      try {
        await ops.deleteFirewallRule(vpsCtxOf(account), account.externalRef, c.req.param("ruleId"));
      } catch {
        /* noop */
      }
    }
    return c.redirect(`/panel/vps/${account.id}?m=firewall`);
  });

  app.post("/panel/vps/:id/power", async (c) => {
    if (!(await actorOf(c.req.raw))) return c.redirect("/panel/login");
    const account = await vpsInScope(c.req.raw, c.req.param("id"));
    if (!account) return c.notFound();
    const ops = deps.resolveVpsManager?.(account)?.vps;
    const action = String((await c.req.parseBody())["action"] ?? "");
    if (ops && (action === "start" || action === "stop" || action === "reboot")) {
      try {
        await ops.setPower(vpsCtxOf(account), account.externalRef, action);
      } catch {
        /* noop */
      }
    }
    return c.redirect(`/panel/vps/${account.id}`);
  });

  app.post("/panel/vps/:id/reinstall", async (c) => {
    if (!(await actorOf(c.req.raw))) return c.redirect("/panel/login");
    const account = await vpsInScope(c.req.raw, c.req.param("id"));
    if (!account) return c.notFound();
    const ops = deps.resolveVpsManager?.(account)?.vps;
    const os = String((await c.req.parseBody())["os"] ?? "").trim();
    if (ops && os) {
      try {
        await ops.reinstall(vpsCtxOf(account), account.externalRef, os);
      } catch {
        /* noop */
      }
    }
    return c.redirect(`/panel/vps/${account.id}?m=os`);
  });

  // ── Módulo "Object Storage" (panel de cliente; docs/15, D-013) ──────────────
  const storageInScope = async (req: Request, id: string): Promise<WebAccountCtx | null> => {
    const actor = await actorOf(req);
    if (!actor || !deps.repo.getObjectStorageResource) return null;
    const tree = await deps.getTree();
    return deps.repo.getObjectStorageResource(id, tree.subtree(actor.tenantId));
  };
  const storageCtxOf = (account: WebAccountCtx) => account.agent ?? EMPTY_AGENT;
  const storageOpsOf = (account: WebAccountCtx) => deps.resolveObjectStorageManager?.(account)?.storage;
  const storageKeysOf = (account: WebAccountCtx) => deps.resolveObjectStorageManager?.(account)?.keys;

  app.get("/panel/storage", async (c) => {
    const actor = await actorOf(c.req.raw);
    if (!actor) return c.redirect("/panel/login");
    if (!deps.repo.listObjectStorageResources) return c.notFound();
    const tree = await deps.getTree();
    let accounts: WebAccount[] = [];
    try {
      accounts = await deps.repo.listObjectStorageResources(tree.subtree(actor.tenantId));
    } catch {
      // DB vacía → sin espacios
    }
    return c.html(
      storageIndexView({ brandName: brand(c), role: actor.role, tenantId: actor.tenantId, accounts, locale: localeOf(c) }),
    );
  });

  app.post("/panel/storage/sample", async (c) => {
    const actor = await actorOf(c.req.raw);
    if (!actor) return c.redirect("/panel/login");
    if (deps.ensureSampleObjectStorage) {
      try {
        await deps.ensureSampleObjectStorage(actor.tenantId, actor.userId);
      } catch {
        // vuelve al índice sin crear
      }
    }
    return c.redirect("/panel/storage");
  });

  app.get("/panel/storage/:id", async (c) => {
    if (!(await actorOf(c.req.raw))) return c.redirect("/panel/login");
    const account = await storageInScope(c.req.raw, c.req.param("id"));
    if (!account) return c.notFound();
    const active = c.req.query("m") ?? "buckets";
    const ops = storageOpsOf(account);
    const ctx = storageCtxOf(account);
    let info: StorageInfo = defaultStorageInfo(account.externalRef);
    let buckets: Bucket[] = [];
    let keys: AccessKey[] = [];
    let bucketQuota: { used: number; limit: number | null } | undefined;
    try {
      if (ops) {
        info = await ops.info(ctx, account.externalRef);
        if (active === "buckets") {
          buckets = await ops.listBuckets(ctx, account.externalRef);
          bucketQuota = await quotaOf(account, "object-storage", "bucket", "buckets");
        }
      }
      if (active === "keys") keys = (await storageKeysOf(account)?.listAccessKeys(ctx, account.externalRef)) ?? [];
    } catch {
      // sin datos → endpoint por defecto
    }
    return c.html(
      storageContextView({ brandName: brand(c), account, active, info, buckets, keys, ...(bucketQuota ? { bucketQuota } : {}) }),
    );
  });

  app.post("/panel/storage/:id/keys", async (c) => {
    if (!(await actorOf(c.req.raw))) return c.redirect("/panel/login");
    const account = await storageInScope(c.req.raw, c.req.param("id"));
    if (!account) return c.notFound();
    const keysOps = storageKeysOf(account);
    const ctx = storageCtxOf(account);
    let newKey: NewAccessKey | undefined;
    let keys: AccessKey[] = [];
    try {
      if (keysOps) {
        newKey = await keysOps.createAccessKey(ctx, account.externalRef);
        keys = await keysOps.listAccessKeys(ctx, account.externalRef);
      }
    } catch {
      /* noop */
    }
    // Render directo (no redirect) para mostrar el secreto UNA sola vez.
    const info = (await storageOpsOf(account)?.info(ctx, account.externalRef).catch(() => undefined)) ?? defaultStorageInfo(account.externalRef);
    return c.html(
      storageContextView({ brandName: brand(c), account, active: "keys", info, keys, ...(newKey ? { newKey } : {}) }),
    );
  });

  app.post("/panel/storage/:id/keys/:keyId/delete", async (c) => {
    if (!(await actorOf(c.req.raw))) return c.redirect("/panel/login");
    const account = await storageInScope(c.req.raw, c.req.param("id"));
    if (!account) return c.notFound();
    const keysOps = storageKeysOf(account);
    if (keysOps) {
      try {
        await keysOps.deleteAccessKey(storageCtxOf(account), account.externalRef, c.req.param("keyId"));
      } catch {
        /* noop */
      }
    }
    return c.redirect(`/panel/storage/${account.id}?m=keys`);
  });

  app.post("/panel/storage/:id/buckets", async (c) => {
    if (!(await actorOf(c.req.raw))) return c.redirect("/panel/login");
    const account = await storageInScope(c.req.raw, c.req.param("id"));
    if (!account) return c.notFound();
    const ops = storageOpsOf(account);
    const f = await c.req.parseBody();
    const name = String(f["name"] ?? "").trim();
    const access = String(f["access"] ?? "private") === "public" ? "public" : "private";
    if (ops && name && !quotaBlocked(await quotaOf(account, "object-storage", "bucket", "buckets"))) {
      try {
        await ops.createBucket(storageCtxOf(account), account.externalRef, { name, access });
      } catch {
        /* noop */
      }
    }
    return c.redirect(`/panel/storage/${account.id}?m=buckets`);
  });

  app.post("/panel/storage/:id/buckets/:name/access", async (c) => {
    if (!(await actorOf(c.req.raw))) return c.redirect("/panel/login");
    const account = await storageInScope(c.req.raw, c.req.param("id"));
    if (!account) return c.notFound();
    const ops = storageOpsOf(account);
    const access = String((await c.req.parseBody())["access"] ?? "private") === "public" ? "public" : "private";
    if (ops) {
      try {
        await ops.setBucketAccess(storageCtxOf(account), account.externalRef, c.req.param("name"), access);
      } catch {
        /* noop */
      }
    }
    return c.redirect(`/panel/storage/${account.id}?m=buckets`);
  });

  app.post("/panel/storage/:id/buckets/:name/delete", async (c) => {
    if (!(await actorOf(c.req.raw))) return c.redirect("/panel/login");
    const account = await storageInScope(c.req.raw, c.req.param("id"));
    if (!account) return c.notFound();
    const ops = storageOpsOf(account);
    if (ops) {
      try {
        await ops.deleteBucket(storageCtxOf(account), account.externalRef, c.req.param("name"));
      } catch {
        /* noop */
      }
    }
    return c.redirect(`/panel/storage/${account.id}?m=buckets`);
  });

  // ── Infraestructura (owner/reseller): Nodos con el agente ───────────────────
  const adminOnly = (role: string) => role === "owner_admin" || role === "reseller_admin";

  app.get("/panel/infra", async (c) => {
    const actor = await actorOf(c.req.raw);
    if (!actor) return c.redirect("/panel/login");
    if (!adminOnly(actor.role)) return c.redirect("/panel");
    const scope = (await deps.getTree()).subtree(actor.tenantId);
    const nodes = deps.listNodes ? await deps.listNodes(scope).catch(() => []) : [];
    const web = deps.repo.listWebResources ? await deps.repo.listWebResources(scope).catch(() => []) : [];
    const email = deps.repo.listEmailResources ? await deps.repo.listEmailResources(scope).catch(() => []) : [];
    const attachables = [
      ...web.map((r) => ({ id: r.id, label: r.label, kind: "web" })),
      ...email.map((r) => ({ id: r.id, label: r.label, kind: "email" })),
    ];
    const msg = c.req.query("msg");
    return c.html(
      infraView({ brandName: brand(c), locale: localeOf(c), nodes, attachables, ...(msg ? { message: msg } : {}) }),
    );
  });

  // Catálogo de proveedores VPS + planificador de capacidad (precios + clientes/plan).
  app.get("/panel/capacity", async (c) => {
    const actor = await actorOf(c.req.raw);
    if (!actor) return c.redirect("/panel/login");
    if (!adminOnly(actor.role)) return c.redirect("/panel");
    const q = c.req.query();
    // Number(undefined) = NaN → normalizeAssumptions cae al valor por defecto.
    const assumptions = normalizeAssumptions({
      ramReserveMb: Number(q["ram"]),
      diskReserveGb: Number(q["disk"]),
      clientsPerVcpu: Number(q["cpc"]),
    });
    const rows = buildCapacityTable(assumptions);
    return c.html(
      capacityView({ brandName: brand(c), locale: localeOf(c), rows, assumptions, profiles: DEFAULT_PROFILES, asOf: CATALOG_AS_OF }),
    );
  });

  app.post("/panel/infra/nodes", async (c) => {
    const actor = await actorOf(c.req.raw);
    if (!actor) return c.redirect("/panel/login");
    if (!adminOnly(actor.role)) return c.redirect("/panel");
    const f = await c.req.parseBody();
    const name = String(f["name"] ?? "").trim();
    const agentUrl = String(f["agentUrl"] ?? "").trim();
    const agentToken = String(f["agentToken"] ?? "").trim();
    const region = String(f["region"] ?? "").trim();
    const capabilities = ["web", "email", "db", "dns"].filter((k) => f[`cap_${k}`]);
    if (deps.createNode && name && agentUrl && agentToken) {
      try {
        await deps.createNode({ tenantId: actor.tenantId, name, agentUrl, agentToken, capabilities, ...(region ? { region } : {}) });
      } catch {
        /* noop */
      }
    }
    return c.redirect("/panel/infra");
  });

  app.post("/panel/infra/nodes/:id/delete", async (c) => {
    const actor = await actorOf(c.req.raw);
    if (!actor) return c.redirect("/panel/login");
    if (!adminOnly(actor.role)) return c.redirect("/panel");
    if (deps.deleteNode) {
      const scope = (await deps.getTree()).subtree(actor.tenantId);
      try {
        await deps.deleteNode(c.req.param("id"), scope);
      } catch {
        /* noop */
      }
    }
    return c.redirect("/panel/infra");
  });

  app.post("/panel/infra/nodes/:id/ping", async (c) => {
    const actor = await actorOf(c.req.raw);
    if (!actor) return c.redirect("/panel/login");
    if (!adminOnly(actor.role)) return c.redirect("/panel");
    let status = "unknown";
    if (deps.pingNode) {
      const scope = (await deps.getTree()).subtree(actor.tenantId);
      try {
        status = await deps.pingNode(c.req.param("id"), scope);
      } catch {
        /* noop */
      }
    }
    return c.redirect(`/panel/infra?msg=${encodeURIComponent(`Estado del nodo: ${status}`)}`);
  });

  app.post("/panel/infra/attach", async (c) => {
    const actor = await actorOf(c.req.raw);
    if (!actor) return c.redirect("/panel/login");
    if (!adminOnly(actor.role)) return c.redirect("/panel");
    const f = await c.req.parseBody();
    const resourceId = String(f["resourceId"] ?? "");
    const nodeId = String(f["nodeId"] ?? "");
    let ok = false;
    if (deps.attachNode && resourceId && nodeId) {
      const scope = (await deps.getTree()).subtree(actor.tenantId);
      try {
        ok = await deps.attachNode(resourceId, nodeId, scope);
      } catch {
        /* noop */
      }
    }
    return c.redirect(
      `/panel/infra?msg=${encodeURIComponent(ok ? "Nodo atachado al recurso (ahora usa el agente real)." : "No se pudo atachar.")}`,
    );
  });

  // ── Comercial: planes, alta (manual), facturas ──────────────────────────────
  const PLAN_DIM: Record<string, string> = { web: "sites", email: "mailboxes", db: "databases", dns: "zones", vps: "vcpu" };

  app.get("/panel/plans", async (c) => {
    const actor = await actorOf(c.req.raw);
    if (!actor) return c.redirect("/panel/login");
    if (!adminOnly(actor.role)) return c.redirect("/panel");
    const scope = (await deps.getTree()).subtree(actor.tenantId);
    const plans = deps.listPlans ? await deps.listPlans(scope).catch(() => []) : [];
    return c.html(plansView({ brandName: brand(c), locale: localeOf(c), plans }));
  });

  app.post("/panel/plans", async (c) => {
    const actor = await actorOf(c.req.raw);
    if (!actor) return c.redirect("/panel/login");
    if (!adminOnly(actor.role)) return c.redirect("/panel");
    const f = await c.req.parseBody();
    const name = String(f["name"] ?? "").trim();
    const price = Number(f["price"] ?? 0) || 0;
    const currency = String(f["currency"] ?? "PEN").trim() || "PEN";
    const billingCycle = String(f["billingCycle"] ?? "monthly");
    const entitlements: { serviceType: string; limits: Record<string, number> }[] = [];
    for (const st of Object.keys(PLAN_DIM)) {
      if (f[`cap_${st}`]) {
        const lim = Number(f[`limit_${st}`] ?? 0) || 0;
        entitlements.push({ serviceType: st, limits: { [PLAN_DIM[st]!]: lim } });
      }
    }
    if (deps.createPlan && name) {
      try {
        await deps.createPlan({ tenantId: actor.tenantId, name, price, currency, billingCycle, entitlements });
      } catch {
        /* noop */
      }
    }
    return c.redirect("/panel/plans");
  });

  app.post("/panel/plans/:id/subscribe", async (c) => {
    const actor = await actorOf(c.req.raw);
    if (!actor) return c.redirect("/panel/login");
    if (deps.subscribePlan) {
      try {
        await deps.subscribePlan({ sellerTenantId: actor.tenantId, customerId: actor.userId, planId: c.req.param("id") });
      } catch {
        /* noop */
      }
    }
    return c.redirect("/panel/invoices");
  });

  app.get("/panel/invoices", async (c) => {
    const actor = await actorOf(c.req.raw);
    if (!actor) return c.redirect("/panel/login");
    const scope = (await deps.getTree()).subtree(actor.tenantId);
    const admin = adminOnly(actor.role);
    // Cliente: solo SUS facturas; admin: todo el alcance + cola de revisión.
    const invoices = deps.listInvoices
      ? await deps.listInvoices(scope, admin ? undefined : actor.userId).catch(() => [])
      : [];
    const pendingInvoiceIds = deps.pendingProofInvoiceIds
      ? await deps.pendingProofInvoiceIds(scope).catch(() => [])
      : [];
    const rejectedInvoiceIds = deps.rejectedProofInvoiceIds
      ? await deps.rejectedProofInvoiceIds(scope).catch(() => [])
      : [];
    const pendingProofs = admin && deps.listPendingProofs ? await deps.listPendingProofs(scope).catch(() => []) : [];
    const paymentInstructions = deps.getPaymentInstructions
      ? await deps.getPaymentInstructions(actor.tenantId).catch(() => null)
      : null;
    return c.html(
      invoicesView({
        brandName: brand(c), locale: localeOf(c), role: actor.role, invoices,
        pendingInvoiceIds, rejectedInvoiceIds, pendingProofs,
        ...(paymentInstructions ? { paymentInstructions } : {}),
      }),
    );
  });

  // Admin guarda los datos bancarios (a qué cuenta transferir).
  app.post("/panel/invoices/instructions", async (c) => {
    const actor = await actorOf(c.req.raw);
    if (!actor) return c.redirect("/panel/login");
    if (!adminOnly(actor.role)) return c.redirect("/panel");
    const body = String((await c.req.parseBody())["body"] ?? "").trim();
    if (deps.upsertPaymentInstructions) {
      try {
        await deps.upsertPaymentInstructions(actor.tenantId, body);
      } catch {
        /* noop */
      }
    }
    return c.redirect("/panel/invoices");
  });

  // Admin marca pagada directamente (gateway manual).
  app.post("/panel/invoices/:id/pay", async (c) => {
    const actor = await actorOf(c.req.raw);
    if (!actor) return c.redirect("/panel/login");
    if (!adminOnly(actor.role)) return c.redirect("/panel");
    if (deps.payInvoice) {
      const scope = (await deps.getTree()).subtree(actor.tenantId);
      try {
        await deps.payInvoice(c.req.param("id"), scope);
      } catch {
        /* noop */
      }
    }
    return c.redirect("/panel/invoices");
  });

  // Cliente: sube un comprobante (foto/PDF) por transferencia → queda en revisión.
  app.post("/panel/invoices/:id/proof", async (c) => {
    const actor = await actorOf(c.req.raw);
    if (!actor) return c.redirect("/panel/login");
    const scope = (await deps.getTree()).subtree(actor.tenantId);
    const body = await c.req.parseBody();
    const file = body["file"];
    const note = String(body["note"] ?? "").trim();
    if (deps.uploadProof && file && typeof file !== "string" && !Array.isArray(file)) {
      const f = file as File;
      const okType = /^(image\/(png|jpe?g|webp|gif)|application\/pdf)$/i.test(f.type);
      if (okType && f.size > 0 && f.size <= 8 * 1024 * 1024) {
        try {
          const bytes = new Uint8Array(await f.arrayBuffer());
          await deps.uploadProof({
            invoiceId: c.req.param("id"), tenantIds: scope, bytes, mime: f.type, sizeBytes: f.size,
            ...(note ? { note } : {}),
          });
        } catch {
          /* noop */
        }
      }
    }
    return c.redirect("/panel/invoices");
  });

  // Servir el archivo del comprobante (scoped): cliente dueño o admin del alcance.
  app.get("/panel/proofs/:id/file", async (c) => {
    const actor = await actorOf(c.req.raw);
    if (!actor) return c.redirect("/panel/login");
    if (!deps.getProofFile) return c.notFound();
    const scope = (await deps.getTree()).subtree(actor.tenantId);
    const f = await deps.getProofFile(c.req.param("id"), scope).catch(() => null);
    if (!f) return c.notFound();
    return new Response(f.bytes as unknown as BodyInit, {
      headers: { "content-type": f.mime, "content-disposition": "inline", "cache-control": "private, no-store" },
    });
  });

  // Admin revisa: aprobar (paga + aprovisiona) o rechazar.
  const reviewRoute = (decision: "approve" | "reject") => async (c: PanelCtx) => {
    const actor = await actorOf(c.req.raw);
    if (!actor) return c.redirect("/panel/login");
    if (!adminOnly(actor.role)) return c.redirect("/panel");
    const id = c.req.param("id");
    if (id && deps.reviewProof) {
      const scope = (await deps.getTree()).subtree(actor.tenantId);
      try {
        const ok = await deps.reviewProof(id, scope, decision, actor.userId);
        // Avisa al cliente del resultado (email; in-app ya lo refleja la factura).
        if (ok && deps.notifyProofResult) await deps.notifyProofResult({ proofId: id, tenantIds: scope, decision });
      } catch {
        /* noop */
      }
    }
    return c.redirect("/panel/invoices");
  };
  app.post("/panel/proofs/:id/approve", reviewRoute("approve"));
  app.post("/panel/proofs/:id/reject", reviewRoute("reject"));

  // ── Equipo: invitaciones de clientes y resellers (owner/reseller) ───────────
  app.get("/panel/team", async (c) => {
    const actor = await actorOf(c.req.raw);
    if (!actor) return c.redirect("/panel/login");
    if (!adminOnly(actor.role)) return c.redirect("/panel");
    const scope = (await deps.getTree()).subtree(actor.tenantId);
    const members = deps.listMemberships ? await deps.listMemberships(scope).catch(() => []) : [];
    const invites = deps.listInvitations ? await deps.listInvitations(scope).catch(() => []) : [];
    const msg = c.req.query("msg");
    return c.html(teamView({ brandName: brand(c), locale: localeOf(c), members, invites, ...(msg ? { message: msg } : {}) }));
  });

  app.post("/panel/team/invite-customer", async (c) => {
    const actor = await actorOf(c.req.raw);
    if (!actor) return c.redirect("/panel/login");
    if (!adminOnly(actor.role)) return c.redirect("/panel");
    const email = String((await c.req.parseBody())["email"] ?? "").trim();
    if (deps.inviteCustomer && email) {
      try {
        await deps.inviteCustomer(actor.tenantId, email);
      } catch {
        /* noop */
      }
    }
    return c.redirect(`/panel/team?msg=${encodeURIComponent(`Invitación creada para ${email}`)}`);
  });

  app.post("/panel/team/invite-reseller", async (c) => {
    const actor = await actorOf(c.req.raw);
    if (!actor) return c.redirect("/panel/login");
    if (!adminOnly(actor.role)) return c.redirect("/panel");
    const f = await c.req.parseBody();
    const name = String(f["name"] ?? "").trim();
    const email = String(f["email"] ?? "").trim();
    if (deps.inviteReseller && name && email) {
      try {
        await deps.inviteReseller(actor.tenantId, name, email);
      } catch {
        /* noop */
      }
    }
    return c.redirect(`/panel/team?msg=${encodeURIComponent(`Reseller invitado: ${email}`)}`);
  });

  // ── White-label: marca del tenant (owner/reseller) ──────────────────────────
  app.get("/panel/brand", async (c) => {
    const actor = await actorOf(c.req.raw);
    if (!actor) return c.redirect("/panel/login");
    if (!adminOnly(actor.role)) return c.redirect("/panel");
    const cur = deps.resolveBrand ? await deps.resolveBrand(actor.tenantId).catch(() => null) : null;
    return c.html(brandView({ brandName: brand(c), locale: localeOf(c), ...(cur ? { current: cur } : {}) }));
  });

  app.post("/panel/brand", async (c) => {
    const actor = await actorOf(c.req.raw);
    if (!actor) return c.redirect("/panel/login");
    if (!adminOnly(actor.role)) return c.redirect("/panel");
    const f = await c.req.parseBody();
    const displayName = String(f["displayName"] ?? "").trim();
    const supportEmail = String(f["supportEmail"] ?? "").trim();
    const locale = String(f["locale"] ?? "es").trim();
    const panelDomain = String(f["panelDomain"] ?? "").trim();
    const logoUrl = String(f["logoUrl"] ?? "").trim();
    const primaryColor = safeColor(String(f["primaryColor"] ?? "").trim()) ?? "";
    // El logo debe ser https (evita mixed-content y src raros); si no, se ignora.
    const logo = /^https:\/\//i.test(logoUrl) ? logoUrl : "";
    if (deps.upsertBrand && displayName) {
      try {
        await deps.upsertBrand({
          tenantId: actor.tenantId,
          displayName,
          locale,
          ...(supportEmail ? { supportEmail } : {}),
          ...(panelDomain ? { panelDomain } : {}),
          ...(logo ? { logoUrl: logo } : {}),
          ...(primaryColor ? { primaryColor } : {}),
        });
      } catch {
        /* noop */
      }
    }
    return c.redirect("/panel/brand");
  });

  return app;
}

export type App = ReturnType<typeof createApp>;
