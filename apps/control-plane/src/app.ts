/**
 * App del control plane (Hono, runtime-agnóstico: Workers/Vercel/Node).
 * Factory con inyección de dependencias para poder testear en memoria sin DB ni
 * auth reales. El wiring real (DB Postgres, sesión better-auth, árbol desde DB)
 * se hace en el entrypoint del runtime (Fase 2/3).
 */
import { Hono } from "hono";
import { TenantTree, type SiteOps, type Website, type AgentContext } from "@paneli/core";
import { assertAccess, scopeTenantIds, ForbiddenError } from "./scope";
import type { Actor } from "./context";
import { loginView, dashboardView, sitesIndexView, siteContextView, layout } from "./panel";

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
  /** Elige el SiteOps para una cuenta (agente real si tiene Nodo, demo si no). */
  resolveSiteOps?: (account: WebAccountCtx) => SiteOps;
  /** Crea (idempotente) una cuenta de hosting de ejemplo bajo el tenant. */
  ensureSampleWebAccount?: (tenantId: string, userId: string) => Promise<string>;
}

const EMPTY_AGENT: AgentContext = { agentUrl: "", agentToken: "" };

export function createApp(deps: AppDeps) {
  const app = new Hono();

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
  const brand = () => deps.brandName ?? "Paneli";

  app.get("/panel/login", (c) => c.html(loginView(brand())));

  app.get("/panel/seed", async (c) => {
    if (!deps.seedDemo) return c.text("seed no disponible", 404);
    const seeded = await deps.seedDemo();
    return c.html(
      layout(
        "Seed",
        brand(),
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
    return c.html(
      dashboardView({
        brandName: brand(),
        role: actor.role,
        tenantId: actor.tenantId,
        scopeTenants: scope,
        subscriptions,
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
    return c.html(sitesIndexView({ brandName: brand(), role: actor.role, tenantId: actor.tenantId, accounts }));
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
    let sites: Website[] = [];
    if (active === "sites" && deps.resolveSiteOps) {
      try {
        sites = await deps.resolveSiteOps(account).listSites(account.agent ?? EMPTY_AGENT, account.externalRef);
      } catch {
        // sin Nodo/agente asignado todavía → lista vacía
      }
    }
    return c.html(siteContextView({ brandName: brand(), account, active, sites }));
  });

  // Crear sitio dentro de la cuenta.
  app.post("/panel/sites/:id/sites", async (c) => {
    if (!(await actorOf(c.req.raw))) return c.redirect("/panel/login");
    const account = await accountInScope(c.req.raw, c.req.param("id"));
    if (!account || !deps.resolveSiteOps) return c.notFound();
    const form = await c.req.parseBody();
    const domain = String(form["domain"] ?? "").trim();
    if (domain) {
      try {
        await deps.resolveSiteOps(account).createSite(account.agent ?? EMPTY_AGENT, account.externalRef, { domain });
      } catch {
        // error del agente → se refleja al recargar (sin sitio nuevo)
      }
    }
    return c.redirect(`/panel/sites/${account.id}`);
  });

  // Borrar sitio.
  app.post("/panel/sites/:id/sites/:siteId/delete", async (c) => {
    if (!(await actorOf(c.req.raw))) return c.redirect("/panel/login");
    const account = await accountInScope(c.req.raw, c.req.param("id"));
    if (!account || !deps.resolveSiteOps) return c.notFound();
    try {
      await deps.resolveSiteOps(account).deleteSite(account.agent ?? EMPTY_AGENT, account.externalRef, c.req.param("siteId"));
    } catch {
      // error del agente → la lista no cambia
    }
    return c.redirect(`/panel/sites/${account.id}`);
  });

  return app;
}

export type App = ReturnType<typeof createApp>;
