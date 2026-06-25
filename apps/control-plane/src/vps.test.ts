import { describe, it, expect } from "vitest";
import {
  TenantTree, type VpsManager, type VpsInstance, type VpsBackup, type FirewallRule, type SshKey, defaultVpsInstance,
} from "@paneli/core";
import { createApp, type Repo, type WebAccountCtx } from "./app";

const tree = new TenantTree([{ id: "owner", parentId: null }]);
const account: WebAccountCtx = { id: "v1", label: "vps-x", status: "active", externalRef: "vps-x", agent: null };

/** App de prueba: actor owner, una instancia `v1`, VpsManager sobre estado local. */
function makeApp() {
  let inst: VpsInstance = defaultVpsInstance("vps-x");
  const backups: VpsBackup[] = [];
  const fw: FirewallRule[] = [];
  const sshKeys: SshKey[] = [];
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
      async listBackups() {
        return backups;
      },
      async createBackup(_c, _r, note) {
        const b: VpsBackup = { id: `b${backups.length + 1}`, createdAt: "2026-01-01T00:00:00Z", note };
        backups.push(b);
        return b;
      },
      async listFirewall() {
        return fw;
      },
      async addFirewallRule(_c, _r, i) {
        const r: FirewallRule = { id: `f${fw.length + 1}`, port: i.port, action: i.action, source: i.source ?? "any" };
        fw.push(r);
        return r;
      },
      async deleteFirewallRule(_c, _r, id) {
        const idx = fw.findIndex((x) => x.id === id);
        if (idx >= 0) fw.splice(idx, 1);
      },
      async listSshKeys() {
        return sshKeys;
      },
      async addSshKey(_c, _r, i) {
        const k: SshKey = { id: `k${sshKeys.length + 1}`, name: i.name, publicKey: i.publicKey };
        sshKeys.push(k);
        return k;
      },
      async deleteSshKey(_c, _r, id) {
        const idx = sshKeys.findIndex((x) => x.id === id);
        if (idx >= 0) sshKeys.splice(idx, 1);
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

  it("crear backup y verlo (?m=backups)", async () => {
    const app = makeApp();
    const r = await app.request("/panel/vps/v1/backups", form("note=antes-de-actualizar"));
    expect(r.status).toBe(302);
    const html = await (await app.request("/panel/vps/v1?m=backups")).text();
    expect(html).toContain("Backups (1)");
    expect(html).toContain("antes-de-actualizar");
  });

  it("añadir regla de firewall y verla (?m=firewall)", async () => {
    const app = makeApp();
    await app.request("/panel/vps/v1/firewall", form("port=443&action=allow&source=any"));
    const html = await (await app.request("/panel/vps/v1?m=firewall")).text();
    expect(html).toContain("Reglas de firewall (1)");
    expect(html).toContain("443");
  });

  it("añadir clave SSH y verla en Acceso (?m=access)", async () => {
    const app = makeApp();
    const r = await app.request("/panel/vps/v1/ssh-keys", form("name=laptop&publicKey=ssh-ed25519%20AAAAkey"));
    expect(r.status).toBe(302);
    const html = await (await app.request("/panel/vps/v1?m=access")).text();
    expect(html).toContain("Claves SSH (1)");
    expect(html).toContain("laptop");
  });
});
