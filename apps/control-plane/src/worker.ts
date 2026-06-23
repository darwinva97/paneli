/**
 * Entrypoint de Cloudflare Workers. Wiring real: Neon (Database port) + better-auth
 * (email/contraseña + plugin admin) montado en /api/auth/*, repos, y el Actor del
 * panel derivado de la sesión (better-auth → membresía).
 */
import {
  createNeonDb, subscriptionsRepo, listTenants, seedDemo, membershipForUser, bootstrapMembership,
  ensureSampleWebAccount,
} from "@paneli/db";
import { TenantTree } from "@paneli/core";
import { agentWebManagement, demoWebManagement } from "@paneli/drivers";
import { createApp } from "./app";
import { actorFromHeaders } from "./context";
import { createAuth } from "./auth";

export interface Env {
  DATABASE_URL: string;
  BETTER_AUTH_SECRET: string;
  BETTER_AUTH_URL: string;
}

// ManagementDriver demo (in-memory, por isolate) para cuentas sin Nodo real:
// hace clickeable el panel de cliente en vivo mientras no hay agente (docs/08).
const demoMgr = demoWebManagement({
  "demo-acct": [{ id: "demo-1", domain: "ejemplo.com", kind: "wordpress", ssl: true }],
});

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const db = createNeonDb(env.DATABASE_URL);
    const auth = createAuth(db, {
      secret: env.BETTER_AUTH_SECRET,
      baseURL: env.BETTER_AUTH_URL,
      onUserCreated: (userId) => bootstrapMembership(db, userId),
    });

    const app = createApp({
      version: "0.1.0",
      brandName: "Paneli",
      getActor: (r) => actorFromHeaders(r.headers),
      getTree: async () => new TenantTree(await listTenants(db)),
      repo: subscriptionsRepo(db),
      resolveManager: (account) => (account.agent ? agentWebManagement() : demoMgr),
      ensureSampleWebAccount: (tenantId, userId) => ensureSampleWebAccount(db, tenantId, userId),
      seedDemo: () => seedDemo(db),
      getSessionActor: async (r) => {
        const s = await auth.api.getSession({ headers: r.headers });
        if (!s) return null;
        const m = await membershipForUser(db, s.user.id);
        return m ? { userId: s.user.id, tenantId: m.tenantId, role: m.role } : null;
      },
    });

    // Montar better-auth (sign-up/sign-in/get-session/sign-out…).
    app.on(["GET", "POST"], "/api/auth/*", (c) => auth.handler(c.req.raw));

    return app.fetch(req);
  },
};
