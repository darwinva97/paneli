import { describe, it, expect } from "vitest";
import { TenantTree } from "@paneli/core";
import { createApp, type Repo } from "./app";
import { actorFromHeaders } from "./context";

const tree = new TenantTree([
  { id: "owner", parentId: null },
  { id: "A", parentId: "owner" },
  { id: "X", parentId: "owner" },
  { id: "X1", parentId: "X" },
  { id: "Y", parentId: "owner" },
  { id: "Y1", parentId: "Y" },
]);

const repo: Repo = {
  async listSubscriptions(ids) {
    return ids.map((id) => ({ id: `s-${id}`, tenantId: id }));
  },
};

const app = createApp({
  version: "test",
  getTree: async () => tree,
  getActor: (req) => actorFromHeaders(req.headers),
  repo,
});

const as = (tenant: string) => ({ headers: { "x-actor-tenant": tenant } });

describe("control-plane / scoping vía HTTP", () => {
  it("health → 200", async () => {
    const res = await app.request("/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: "ok", version: "test" });
  });

  it("sin actor → 401", async () => {
    const res = await app.request("/tenants/X1/subscriptions");
    expect(res.status).toBe(401);
  });

  it("el owner accede a un tenant indirecto (Y1)", async () => {
    const res = await app.request("/tenants/Y1/subscriptions", as("owner"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ subscriptions: [{ id: "s-Y1", tenantId: "Y1" }] });
  });

  it("el reseller X accede a su cliente X1", async () => {
    const res = await app.request("/tenants/X1/subscriptions", as("X"));
    expect(res.status).toBe(200);
  });

  it("el reseller X NO accede a Y1 (otro subárbol) → 403", async () => {
    const res = await app.request("/tenants/Y1/subscriptions", as("X"));
    expect(res.status).toBe(403);
  });

  it("scoping: X sobre sí mismo abarca su subárbol", async () => {
    const res = await app.request("/tenants/X/subscriptions", as("X"));
    const body = (await res.json()) as { subscriptions: { tenantId: string }[] };
    expect(body.subscriptions.map((s) => s.tenantId).sort()).toEqual(["X", "X1"]);
  });

  it("GET /panel/login devuelve el HTML del panel", async () => {
    const res = await app.request("/panel/login");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
    expect(await res.text()).toContain("<form");
  });

  it("GET /panel sin sesión redirige al login", async () => {
    const res = await app.request("/panel");
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/panel/login");
  });
});
