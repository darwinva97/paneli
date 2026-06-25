import { describe, it, expect } from "vitest";
import {
  TenantTree, type ManagementDriver, type Website, type Database, type FtpAccount,
  type DnsRecord, type SslCertificate, type InstalledApp,
} from "@paneli/core";
import { createApp, type Repo, type WebAccountCtx } from "./app";

const tree = new TenantTree([
  { id: "owner", parentId: null },
  { id: "R", parentId: "owner" },
]);

const account: WebAccountCtx = { id: "r1", label: "acct", status: "active", externalRef: "acct", agent: null };

/** App de prueba: actor owner, una cuenta `r1` bajo owner, ManagementDriver demo
 *  sobre los stores `sites`/`dbs` (clave = externalRef "acct"). */
function makeApp(
  sites: Record<string, Website[]>,
  dbs: Record<string, Database[]> = {},
  ftp: Record<string, FtpAccount[]> = {},
  quota?: { used: number; limit: number | null },
) {
  const dnsStore: Record<string, DnsRecord[]> = {};
  const sslStore: Record<string, SslCertificate[]> = {};
  const appsStore: Record<string, InstalledApp[]> = {};
  const mgr: ManagementDriver = {
    id: "demo:web",
    serviceType: "web",
    sites: {
      async listSites(_c, ref) {
        return sites[ref] ?? [];
      },
      async createSite(_c, ref, i) {
        const s: Website = { id: `s${(sites[ref]?.length ?? 0) + 1}`, domain: i.domain };
        sites[ref] = [...(sites[ref] ?? []), s];
        return s;
      },
      async deleteSite(_c, ref, id) {
        sites[ref] = (sites[ref] ?? []).filter((s) => s.id !== id);
      },
    },
    databases: {
      async listDatabases(_c, ref) {
        return dbs[ref] ?? [];
      },
      async createDatabase(_c, ref, i) {
        const d: Database = { name: i.name, user: i.user };
        dbs[ref] = [...(dbs[ref] ?? []), d];
        return d;
      },
      async deleteDatabase(_c, ref, name) {
        dbs[ref] = (dbs[ref] ?? []).filter((d) => d.name !== name);
      },
      phpMyAdminUrl: () => "",
    },
    files: {
      fileManagerUrl: () => "",
      async listFtpAccounts(_c, ref) {
        return ftp[ref] ?? [];
      },
      async createFtpAccount(_c, ref, i) {
        const a: FtpAccount = { username: i.username };
        ftp[ref] = [...(ftp[ref] ?? []), a];
        return a;
      },
      async deleteFtpAccount(_c, ref, username) {
        ftp[ref] = (ftp[ref] ?? []).filter((a) => a.username !== username);
      },
    },
    dns: {
      async listRecords(_c, ref) {
        return dnsStore[ref] ?? [];
      },
      async createRecord(_c, ref, i) {
        const rec: DnsRecord = {
          id: `d${(dnsStore[ref]?.length ?? 0) + 1}`,
          type: i.type,
          name: i.name,
          value: i.value,
          ttl: i.ttl ?? 3600,
          priority: i.priority ?? 0,
        };
        dnsStore[ref] = [...(dnsStore[ref] ?? []), rec];
        return rec;
      },
      async deleteRecord(_c, ref, id) {
        dnsStore[ref] = (dnsStore[ref] ?? []).filter((r) => r.id !== id);
      },
    },
    ssl: {
      async listCertificates(_c, ref) {
        return sslStore[ref] ?? [];
      },
      async issueCertificate(_c, ref, domain) {
        const cert: SslCertificate = { domain, active: true, issuer: "Demo CA", expiresAt: "" };
        sslStore[ref] = [...(sslStore[ref] ?? []).filter((c) => c.domain !== domain), cert];
        return cert;
      },
    },
    apps: {
      async listInstalled(_c, ref) {
        return appsStore[ref] ?? [];
      },
      async install(_c, ref, i) {
        const app: InstalledApp = {
          id: `app${(appsStore[ref]?.length ?? 0) + 1}`,
          app: i.app,
          domain: i.domain,
          version: "latest",
          adminUrl: "",
        };
        appsStore[ref] = [...(appsStore[ref] ?? []), app];
        return app;
      },
      async uninstall(_c, ref, id) {
        appsStore[ref] = (appsStore[ref] ?? []).filter((a) => a.id !== id);
      },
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
    resolveManager: () => mgr,
    siteQuota: async () => quota ?? { used: 0, limit: null },
  });
}

const form = (body: string) => ({
  method: "POST",
  headers: { "content-type": "application/x-www-form-urlencoded" },
  body,
});

describe("control-plane / módulo Sitios web — Sitios (rutas)", () => {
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

  it("crear sitio respeta la cuota del plan (no crea al alcanzar el límite)", async () => {
    const store: Record<string, Website[]> = { acct: [{ id: "s1", domain: "a.com" }] };
    const res = await makeApp(store, {}, {}, { used: 1, limit: 1 }).request(
      "/panel/sites/r1/sites",
      form("domain=nuevo.com"),
    );
    expect(res.status).toBe(302);
    expect(store["acct"]).toHaveLength(1); // bloqueado por cuota: no creó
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

describe("control-plane / módulo Sitios web — Bases de datos (rutas)", () => {
  it("contexto ?m=databases lista las bases vía DatabaseOps", async () => {
    const res = await makeApp({}, { acct: [{ name: "wp", user: "wp" }] }).request("/panel/sites/r1?m=databases");
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("Bases de datos (1)");
    expect(html).toContain("wp");
  });

  it("crear base (POST) la persiste y redirige a ?m=databases", async () => {
    const dbs: Record<string, Database[]> = {};
    const res = await makeApp({}, dbs).request(
      "/panel/sites/r1/databases",
      form("name=tienda&user=t&password=secreta"),
    );
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/panel/sites/r1?m=databases");
    expect(dbs["acct"]?.map((d) => d.name)).toEqual(["tienda"]);
  });

  it("borrar base (POST) la elimina", async () => {
    const dbs: Record<string, Database[]> = { acct: [{ name: "tienda", user: "t" }] };
    const res = await makeApp({}, dbs).request("/panel/sites/r1/databases/tienda/delete", form(""));
    expect(res.status).toBe(302);
    expect(dbs["acct"]).toEqual([]);
  });
});

describe("control-plane / módulo Sitios web — Archivos/FTP (rutas)", () => {
  it("contexto ?m=files lista las cuentas FTP vía FileOps", async () => {
    const res = await makeApp({}, {}, { acct: [{ username: "ftp1" }] }).request("/panel/sites/r1?m=files");
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("Cuentas FTP (1)");
    expect(html).toContain("ftp1");
  });

  it("crear FTP (POST) la persiste y redirige a ?m=files", async () => {
    const ftp: Record<string, FtpAccount[]> = {};
    const res = await makeApp({}, {}, ftp).request(
      "/panel/sites/r1/ftp",
      form("username=ftp_u&password=secreta&homedir=/public_html"),
    );
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/panel/sites/r1?m=files");
    expect(ftp["acct"]?.map((a) => a.username)).toEqual(["ftp_u"]);
  });

  it("borrar FTP (POST) la elimina", async () => {
    const ftp: Record<string, FtpAccount[]> = { acct: [{ username: "ftp_u" }] };
    const res = await makeApp({}, {}, ftp).request("/panel/sites/r1/ftp/ftp_u/delete", form(""));
    expect(res.status).toBe(302);
    expect(ftp["acct"]).toEqual([]);
  });
});

describe("control-plane / módulo Sitios web — DNS y SSL (rutas)", () => {
  it("crear registro DNS y verlo al recargar (?m=dns)", async () => {
    const app = makeApp({});
    const create = await app.request("/panel/sites/r1/dns", form("type=A&name=@&value=1.2.3.4&ttl=3600&priority=0"));
    expect(create.status).toBe(302);
    expect(create.headers.get("location")).toBe("/panel/sites/r1?m=dns");
    const html = await (await app.request("/panel/sites/r1?m=dns")).text();
    expect(html).toContain("Registros DNS (1)");
    expect(html).toContain("1.2.3.4");
  });

  it("emitir SSL y verlo al recargar (?m=ssl)", async () => {
    const app = makeApp({});
    const issue = await app.request("/panel/sites/r1/ssl", form("domain=midominio.com"));
    expect(issue.status).toBe(302);
    expect(issue.headers.get("location")).toBe("/panel/sites/r1?m=ssl");
    const html = await (await app.request("/panel/sites/r1?m=ssl")).text();
    expect(html).toContain("Certificados SSL (1)");
    expect(html).toContain("midominio.com");
  });

  it("instalar WordPress (autoinstalador) y verlo al recargar (?m=apps)", async () => {
    const app = makeApp({});
    const inst = await app.request("/panel/sites/r1/apps", form("app=wordpress&domain=blog.com"));
    expect(inst.status).toBe(302);
    expect(inst.headers.get("location")).toBe("/panel/sites/r1?m=apps");
    const html = await (await app.request("/panel/sites/r1?m=apps")).text();
    expect(html).toContain("Aplicaciones instaladas (1)");
    expect(html).toContain("WordPress");
  });
});
