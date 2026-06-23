/**
 * App del control plane (Hono, runtime-agnóstico: Workers/Vercel/Node).
 * Factory con inyección de dependencias para poder testear en memoria sin DB ni
 * auth reales. El wiring real (DB Postgres, sesión better-auth, árbol desde DB)
 * se hace en el entrypoint del runtime (Fase 2/3).
 */
import { Hono } from "hono";
import { TenantTree } from "@paneli/core";
import { assertAccess, scopeTenantIds, ForbiddenError } from "./scope";
import type { Actor } from "./context";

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

  return app;
}

export type App = ReturnType<typeof createApp>;
