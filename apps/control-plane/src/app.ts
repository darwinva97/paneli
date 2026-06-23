/**
 * App del control plane (Hono, runtime-agnóstico: Workers/Vercel/Node).
 * Factory con inyección de dependencias para poder testear en memoria sin DB ni
 * auth reales. El wiring real (DB Postgres, sesión better-auth, árbol desde DB)
 * se hace en el entrypoint del runtime (Fase 2/3).
 */
import { Hono } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { TenantTree } from "@paneli/core";
import { assertAccess, scopeTenantIds, ForbiddenError } from "./scope";
import type { Actor } from "./context";
import { loginView, dashboardView, layout, type PanelActor } from "./panel";

export interface SubscriptionRow {
  id: string;
  tenantId: string;
}

/** Repositorio de datos (lo implementa el adaptador Postgres en el wiring real). */
export interface Repo {
  listSubscriptions(tenantIds: string[]): Promise<SubscriptionRow[]>;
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
}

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

  // ── Panel (frontend server-rendered; auth demo por cookie) ──────────────────
  const brand = () => deps.brandName ?? "Paneli";

  app.get("/panel/login", (c) => c.html(loginView(brand())));

  app.post("/panel/login", async (c) => {
    const body = await c.req.parseBody();
    const tenantId = String(body["tenantId"] ?? "").trim();
    const role = String(body["role"] ?? "customer");
    if (!tenantId) return c.redirect("/panel/login");
    setCookie(c, "paneli_actor", btoa(JSON.stringify({ role, tenantId })), {
      path: "/",
      httpOnly: true,
      sameSite: "Lax",
    });
    return c.redirect("/panel");
  });

  app.get("/panel/logout", (c) => {
    deleteCookie(c, "paneli_actor", { path: "/" });
    return c.redirect("/panel/login");
  });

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
    const raw = getCookie(c, "paneli_actor");
    let actor: PanelActor | null = null;
    if (raw) {
      try {
        actor = JSON.parse(atob(raw)) as PanelActor;
      } catch {
        actor = null;
      }
    }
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

  return app;
}

export type App = ReturnType<typeof createApp>;
