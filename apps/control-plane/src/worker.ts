/**
 * Entrypoint de Cloudflare Workers. Wiring real: Neon (Database port) + repos +
 * árbol de tenants desde la DB. La auth es aún el stub por cabeceras (TODO:
 * better-auth → Actor). Despliegue: `wrangler deploy` con el secret DATABASE_URL.
 */
import { createNeonDb, subscriptionsRepo, listTenants, seedDemo } from "@paneli/db";
import { TenantTree } from "@paneli/core";
import { createApp } from "./app";
import { actorFromHeaders } from "./context";

export interface Env {
  DATABASE_URL: string;
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const db = createNeonDb(env.DATABASE_URL);
    const app = createApp({
      version: "0.1.0",
      brandName: "Paneli",
      getActor: (r) => actorFromHeaders(r.headers),
      getTree: async () => new TenantTree(await listTenants(db)),
      repo: subscriptionsRepo(db),
      seedDemo: () => seedDemo(db),
    });
    return app.fetch(req);
  },
};
