import { describe, it, expect } from "vitest";
import { TenantTree } from "@paneli/core";
import { createApp, type Repo } from "./app";

const tree = new TenantTree([{ id: "owner", parentId: null }]);

function makeApp(role = "owner_admin") {
  const calls: { cust?: [string, string]; res?: [string, string, string] } = {};
  const repo: Repo = {
    async listSubscriptions() {
      return [];
    },
  };
  const app = createApp({
    version: "test",
    getTree: async () => tree,
    getActor: () => ({ userId: "u", tenantId: "owner", role }),
    getSessionActor: async () => ({ userId: "u", tenantId: "owner", role }),
    repo,
    listMemberships: async () => [{ email: "yo@x.com", role: "owner_admin", tenantId: "owner" }],
    listInvitations: async () => [{ email: "pend@x.com", role: "customer", tenantId: "owner", used: false }],
    inviteCustomer: async (t, e) => {
      calls.cust = [t, e];
      return "i1";
    },
    inviteReseller: async (t, n, e) => {
      calls.res = [t, n, e];
      return "i2";
    },
  });
  return { app, calls };
}

const form = (body: string) => ({
  method: "POST",
  headers: { "content-type": "application/x-www-form-urlencoded" },
  body,
});

describe("control-plane / Equipo (rutas)", () => {
  it("owner ve el equipo (miembros + invitaciones); un customer es redirigido", async () => {
    const ok = await makeApp("owner_admin").app.request("/panel/team");
    expect(ok.status).toBe(200);
    const html = await ok.text();
    expect(html).toContain("pend@x.com");
    expect(html).toContain("Invitar cliente");
    const cust = await makeApp("customer").app.request("/panel/team");
    expect(cust.status).toBe(302);
    expect(cust.headers.get("location")).toBe("/panel");
  });

  it("invitar cliente llama a inviteCustomer con el tenant del actor", async () => {
    const { app, calls } = makeApp("owner_admin");
    const res = await app.request("/panel/team/invite-customer", form("email=nuevo@x.com"));
    expect(res.status).toBe(302);
    expect(calls.cust).toEqual(["owner", "nuevo@x.com"]);
  });

  it("invitar reseller llama a inviteReseller con nombre + email", async () => {
    const { app, calls } = makeApp("owner_admin");
    await app.request("/panel/team/invite-reseller", form("name=Ana&email=ana@x.com"));
    expect(calls.res).toEqual(["owner", "Ana", "ana@x.com"]);
  });
});
