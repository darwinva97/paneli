import { describe, it, expect } from "vitest";
import { TenantTree, type DomainManager, type DnsRecord, type ContactProfile } from "@paneli/core";
import { createApp, type Repo, type WebAccountCtx } from "./app";

const tree = new TenantTree([{ id: "owner", parentId: null }]);
const account: WebAccountCtx = {
  id: "d1",
  label: "midominio.com",
  status: "active",
  externalRef: "midominio.com",
  agent: null,
};

/** App de prueba: actor owner, un dominio `d1`, DomainManager (dns+contacts) sobre stores. */
function makeApp(registered: Record<string, boolean> = {}) {
  const dns: Record<string, DnsRecord[]> = {};
  const contacts: Record<string, ContactProfile[]> = {};
  const mgr: DomainManager = {
    id: "db:domain",
    serviceType: "domain",
    dns: {
      async listRecords(_c, ref) {
        return dns[ref] ?? [];
      },
      async createRecord(_c, ref, i) {
        const r: DnsRecord = {
          id: `d${(dns[ref]?.length ?? 0) + 1}`,
          type: i.type,
          name: i.name,
          value: i.value,
          ttl: i.ttl ?? 3600,
          priority: i.priority ?? 0,
        };
        dns[ref] = [...(dns[ref] ?? []), r];
        return r;
      },
      async deleteRecord(_c, ref, id) {
        dns[ref] = (dns[ref] ?? []).filter((r) => r.id !== id);
      },
    },
    contacts: {
      async list(_c, ref) {
        return contacts[ref] ?? [];
      },
      async create(_c, ref, i) {
        const c: ContactProfile = { name: i.name, email: i.email, phone: i.phone ?? "" };
        contacts[ref] = [...(contacts[ref] ?? []), c];
        return c;
      },
      async delete(_c, ref, name) {
        contacts[ref] = (contacts[ref] ?? []).filter((c) => c.name !== name);
      },
    },
  };
  const repo: Repo = {
    async listSubscriptions() {
      return [];
    },
    async listDomainResources(ids) {
      return ids.includes("owner") ? [{ id: "d1", label: "midominio.com", status: "active" }] : [];
    },
    async getDomainResource(id, ids) {
      return id === "d1" && ids.includes("owner") ? account : null;
    },
  };
  return createApp({
    version: "test",
    getTree: async () => tree,
    getActor: () => ({ userId: "u", tenantId: "owner", role: "owner_admin" }),
    getSessionActor: async () => ({ userId: "u", tenantId: "owner", role: "owner_admin" }),
    repo,
    resolveDomainManager: () => mgr,
    registerDomain: async (_t, _u, domain) => ({ id: "d1", taken: registered[domain] ?? false }),
  });
}

const form = (body: string) => ({
  method: "POST",
  headers: { "content-type": "application/x-www-form-urlencoded" },
  body,
});

describe("control-plane / módulo Dominios (rutas)", () => {
  it("portafolio lista los dominios del alcance", async () => {
    const res = await makeApp().request("/panel/domains");
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('href="/panel/domains/d1"');
  });

  it("registrar dominio disponible redirige al dominio", async () => {
    const res = await makeApp().request("/panel/domains/register", form("domain=nuevo.com"));
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/panel/domains/d1");
  });

  it("registrar dominio tomado redirige con mensaje", async () => {
    const res = await makeApp({ "tomado.com": true }).request("/panel/domains/register", form("domain=tomado.com"));
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toContain("msg=");
  });

  it("crear contacto y verlo (?m=contacts)", async () => {
    const app = makeApp();
    await app.request("/panel/domains/d1/contacts", form("name=Juan&email=j@x.com"));
    const html = await (await app.request("/panel/domains/d1?m=contacts")).text();
    expect(html).toContain("Perfiles de contacto (1)");
    expect(html).toContain("Juan");
  });

  it("crear registro DNS del dominio y verlo (?m=dns)", async () => {
    const app = makeApp();
    await app.request("/panel/domains/d1/dns", form("type=A&name=@&value=9.9.9.9&ttl=3600&priority=0"));
    const html = await (await app.request("/panel/domains/d1?m=dns")).text();
    expect(html).toContain("Registros DNS (1)");
    expect(html).toContain("9.9.9.9");
  });

  it("dominio fuera de alcance → 404", async () => {
    expect((await makeApp().request("/panel/domains/nope")).status).toBe(404);
  });
});
