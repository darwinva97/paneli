import { describe, it, expect } from "vitest";
import { TenantTree } from "@paneli/core";
import { createApp, type Repo } from "./app";

const tree = new TenantTree([{ id: "owner", parentId: null }]);

function makeApp(opts: { role?: string; brand?: { displayName: string; locale: string; supportEmail: string | null } | null } = {}) {
  const calls: { upsert?: { tenantId: string; displayName: string; locale?: string; supportEmail?: string } } = {};
  const repo: Repo = {
    async listSubscriptions() {
      return [];
    },
  };
  const app = createApp({
    version: "test",
    getTree: async () => tree,
    getActor: () => ({ userId: "u", tenantId: "owner", role: opts.role ?? "owner_admin" }),
    getSessionActor: async () => ({ userId: "u", tenantId: "owner", role: opts.role ?? "owner_admin" }),
    repo,
    resolveBrand: async () => opts.brand ?? null,
    upsertBrand: async (input) => {
      calls.upsert = input;
    },
  });
  return { app, calls };
}

const form = (body: string) => ({
  method: "POST",
  headers: { "content-type": "application/x-www-form-urlencoded" },
  body,
});

describe("control-plane / White-label (marca)", () => {
  it("la marca del tenant reemplaza 'Paneli' en el panel", async () => {
    const { app } = makeApp({ brand: { displayName: "Hosting Ana", locale: "es", supportEmail: null } });
    const html = await (await app.request("/panel")).text();
    expect(html).toContain("Hosting Ana");
  });

  it("sin marca, usa 'Paneli' por defecto", async () => {
    const { app } = makeApp({ brand: null });
    const html = await (await app.request("/panel")).text();
    expect(html).toContain("Paneli");
  });

  it("guardar marca llama a upsertBrand con el tenant del actor", async () => {
    const { app, calls } = makeApp({});
    const res = await app.request("/panel/brand", form("displayName=Mi+Marca&locale=en&supportEmail=s@x.com"));
    expect(res.status).toBe(302);
    expect(calls.upsert).toMatchObject({ tenantId: "owner", displayName: "Mi Marca", locale: "en", supportEmail: "s@x.com" });
  });

  it("un customer no accede a /panel/brand", async () => {
    const { app } = makeApp({ role: "customer" });
    const res = await app.request("/panel/brand");
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/panel");
  });
});
