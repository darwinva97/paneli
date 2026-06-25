import { describe, it, expect } from "vitest";
import { TenantTree } from "@paneli/core";
import { createApp, type Repo } from "./app";

const tree = new TenantTree([{ id: "owner", parentId: null }]);
const app = createApp({
  version: "test",
  getTree: async () => tree,
  getActor: () => ({ userId: "u", tenantId: "owner", role: "owner_admin" }),
  getSessionActor: async () => ({ userId: "u", tenantId: "owner", role: "owner_admin" }),
  repo: {
    async listSubscriptions() {
      return [];
    },
  } as Repo,
  ensureSampleWebAccount: async () => "r1",
});

const post = (origin?: string) => {
  const headers: Record<string, string> = { "content-type": "application/x-www-form-urlencoded" };
  if (origin) headers["origin"] = origin;
  return app.request("http://paneli.test/panel/sites/sample", { method: "POST", headers, body: "" });
};

describe("CSRF (chequeo de Origin en POST del panel)", () => {
  it("rechaza POST con Origin de otro host (403)", async () => {
    const res = await post("https://evil.com");
    expect(res.status).toBe(403);
  });

  it("permite POST del mismo origen", async () => {
    const res = await post("http://paneli.test");
    expect(res.status).toBe(302);
  });

  it("permite POST sin Origin (cliente no-navegador)", async () => {
    const res = await post();
    expect(res.status).toBe(302);
  });
});
