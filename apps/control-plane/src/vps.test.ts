import { describe, it, expect } from "vitest";
import { TenantTree, type VpsManager, type VpsInstance, defaultVpsInstance } from "@paneli/core";
import { createApp, type Repo, type WebAccountCtx } from "./app";

const tree = new TenantTree([{ id: "owner", parentId: null }]);
const account: WebAccountCtx = { id: "v1", label: "vps-x", status: "active", externalRef: "vps-x", agent: null };

/** App de prueba: actor owner, una instancia `v1`, VpsManager sobre estado local. */
function makeApp() {
  let inst: VpsInstance = defaultVpsInstance("vps-x");
  const mgr: VpsManager = {
    id: "db:vps",
    serviceType: "vps",
    vps: {
      async get() {
        return inst;
      },
      async setPower(_c, _r, action) {
        inst = { ...inst, power: action === "stop" ? "stopped" : "running" };
        return inst;
      },
      async reinstall(_c, _r, os) {
        inst = { ...inst, os, power: "running" };
        return inst;
      },
    },
  };
  const repo: Repo = {
    async listSubscriptions() {
      return [];
    },
    async listVpsResources(ids) {
      return ids.includes("owner") ? [{ id: "v1", label: "vps-x", status: "active" }] : [];
    },
    async getVpsResource(id, ids) {
      return id === "v1" && ids.includes("owner") ? account : null;
    },
  };
  return createApp({
    version: "test",
    getTree: async () => tree,
    getActor: () => ({ userId: "u", tenantId: "owner", role: "owner_admin" }),
    getSessionActor: async () => ({ userId: "u", tenantId: "owner", role: "owner_admin" }),
    repo,
    resolveVpsManager: () => mgr,
  });
}

const form = (body: string) => ({
  method: "POST",
  headers: { "content-type": "application/x-www-form-urlencoded" },
  body,
});

describe("control-plane / módulo VPS (rutas)", () => {
  it("índice lista las instancias del alcance", async () => {
    const res = await makeApp().request("/panel/vps");
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('href="/panel/vps/v1"');
  });

  it("apagar (power) persiste y se ve en el contexto", async () => {
    const app = makeApp();
    const r = await app.request("/panel/vps/v1/power", form("action=stop"));
    expect(r.status).toBe(302);
    expect(await (await app.request("/panel/vps/v1")).text()).toContain("apagada");
  });

  it("reinstalar cambia el OS y redirige a ?m=os", async () => {
    const app = makeApp();
    const r = await app.request("/panel/vps/v1/reinstall", form("os=debian-12"));
    expect(r.status).toBe(302);
    expect(r.headers.get("location")).toBe("/panel/vps/v1?m=os");
    expect(await (await app.request("/panel/vps/v1?m=os")).text()).toContain("debian-12");
  });

  it("instancia fuera de alcance → 404", async () => {
    expect((await makeApp().request("/panel/vps/nope")).status).toBe(404);
  });
});
