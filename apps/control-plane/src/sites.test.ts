import { describe, it, expect } from "vitest";
import { TenantTree, type SiteOps, type Website } from "@paneli/core";
import { createApp, type Repo, type WebAccountCtx } from "./app";

const tree = new TenantTree([
  { id: "owner", parentId: null },
  { id: "R", parentId: "owner" },
]);

const account: WebAccountCtx = { id: "r1", label: "acct", status: "active", externalRef: "acct", agent: null };

/** App de prueba: actor owner, una cuenta `r1` bajo owner, SiteOps sobre `store`. */
function makeApp(store: Record<string, Website[]>) {
  const ops: SiteOps = {
    async listSites(_c, ref) {
      return store[ref] ?? [];
    },
    async createSite(_c, ref, i) {
      const site: Website = { id: `s${(store[ref]?.length ?? 0) + 1}`, domain: i.domain };
      store[ref] = [...(store[ref] ?? []), site];
      return site;
    },
    async deleteSite(_c, ref, id) {
      store[ref] = (store[ref] ?? []).filter((s) => s.id !== id);
    },
  };
  const repo: Repo = {
    async listSubscriptions() {
      return [];
    },
    async listWebResources(ids) {
      return ids.includes("owner") ? [{ id: "r1", label: "acct", status: "active" }] : [];
    },
    async getWebResource(id, ids) {
      return id === "r1" && ids.includes("owner") ? account : null;
    },
  };
  return createApp({
    version: "test",
    getTree: async () => tree,
    getActor: () => ({ userId: "u", tenantId: "owner", role: "owner_admin" }),
    getSessionActor: async () => ({ userId: "u", tenantId: "owner", role: "owner_admin" }),
    repo,
    resolveSiteOps: () => ops,
  });
}

const form = (body: string) => ({
  method: "POST",
  headers: { "content-type": "application/x-www-form-urlencoded" },
  body,
});

describe("control-plane / módulo Sitios web (rutas)", () => {
  it("índice lista las cuentas del alcance", async () => {
    const res = await makeApp({}).request("/panel/sites");
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('href="/panel/sites/r1"');
  });

  it("contexto del recurso lista los sitios vía SiteOps", async () => {
    const res = await makeApp({ acct: [{ id: "s1", domain: "uno.com" }] }).request("/panel/sites/r1");
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("uno.com");
  });

  it("crear sitio (POST) lo persiste y redirige al recurso", async () => {
    const store: Record<string, Website[]> = {};
    const res = await makeApp(store).request("/panel/sites/r1/sites", form("domain=nuevo.com"));
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/panel/sites/r1");
    expect(store["acct"]?.map((s) => s.domain)).toEqual(["nuevo.com"]);
  });

  it("borrar sitio (POST) lo elimina", async () => {
    const store: Record<string, Website[]> = { acct: [{ id: "s1", domain: "x.com" }] };
    const res = await makeApp(store).request("/panel/sites/r1/sites/s1/delete", form(""));
    expect(res.status).toBe(302);
    expect(store["acct"]).toEqual([]);
  });

  it("recurso fuera de alcance / inexistente → 404", async () => {
    const res = await makeApp({}).request("/panel/sites/nope");
    expect(res.status).toBe(404);
  });

  it("POST /panel/sites/sample crea la cuenta de ejemplo y redirige al índice", async () => {
    let called: [string, string] | null = null;
    const app = createApp({
      version: "test",
      getTree: async () => tree,
      getActor: () => ({ userId: "u", tenantId: "owner", role: "owner_admin" }),
      getSessionActor: async () => ({ userId: "u", tenantId: "owner", role: "owner_admin" }),
      repo: { async listSubscriptions() { return []; } },
      ensureSampleWebAccount: async (t, u) => {
        called = [t, u];
        return "r-new";
      },
    });
    const res = await app.request("/panel/sites/sample", form(""));
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/panel/sites");
    expect(called).toEqual(["owner", "u"]);
  });
});
