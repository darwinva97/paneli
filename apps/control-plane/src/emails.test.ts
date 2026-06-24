import { describe, it, expect } from "vitest";
import { TenantTree, type EmailManager, type Mailbox, type Forwarder, type EmailAlias } from "@paneli/core";
import { createApp, type Repo, type WebAccountCtx } from "./app";

const tree = new TenantTree([{ id: "owner", parentId: null }]);
const account: WebAccountCtx = { id: "e1", label: "mail", status: "active", externalRef: "mail", agent: null };

/** App de prueba: actor owner, un servicio de correo `e1`, EmailManager sobre stores. */
function makeApp() {
  const mb: Record<string, Mailbox[]> = {};
  const fw: Record<string, Forwarder[]> = {};
  const al: Record<string, EmailAlias[]> = {};
  const mgr: EmailManager = {
    id: "demo:email",
    serviceType: "email",
    mailboxes: {
      async list(_c, ref) {
        return mb[ref] ?? [];
      },
      async create(_c, ref, i) {
        const m: Mailbox = { address: i.address, quotaMb: i.quotaMb ?? 1024 };
        mb[ref] = [...(mb[ref] ?? []), m];
        return m;
      },
      async delete(_c, ref, address) {
        mb[ref] = (mb[ref] ?? []).filter((m) => m.address !== address);
      },
    },
    forwarders: {
      async list(_c, ref) {
        return fw[ref] ?? [];
      },
      async create(_c, ref, i) {
        fw[ref] = [...(fw[ref] ?? []), i];
        return i;
      },
      async delete(_c, ref, from) {
        fw[ref] = (fw[ref] ?? []).filter((f) => f.from !== from);
      },
    },
    aliases: {
      async list(_c, ref) {
        return al[ref] ?? [];
      },
      async create(_c, ref, i) {
        al[ref] = [...(al[ref] ?? []), i];
        return i;
      },
      async delete(_c, ref, alias) {
        al[ref] = (al[ref] ?? []).filter((a) => a.alias !== alias);
      },
    },
  };
  const repo: Repo = {
    async listSubscriptions() {
      return [];
    },
    async listEmailResources(ids) {
      return ids.includes("owner") ? [{ id: "e1", label: "mail", status: "active" }] : [];
    },
    async getEmailResource(id, ids) {
      return id === "e1" && ids.includes("owner") ? account : null;
    },
  };
  return createApp({
    version: "test",
    getTree: async () => tree,
    getActor: () => ({ userId: "u", tenantId: "owner", role: "owner_admin" }),
    getSessionActor: async () => ({ userId: "u", tenantId: "owner", role: "owner_admin" }),
    repo,
    resolveEmailManager: () => mgr,
  });
}

const form = (body: string) => ({
  method: "POST",
  headers: { "content-type": "application/x-www-form-urlencoded" },
  body,
});

describe("control-plane / módulo Emails (rutas)", () => {
  it("índice lista los servicios de correo del alcance", async () => {
    const res = await makeApp().request("/panel/emails");
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('href="/panel/emails/e1"');
  });

  it("crear buzón → persiste y se ve al recargar", async () => {
    const app = makeApp();
    const r = await app.request("/panel/emails/e1/mailboxes", form("address=hola@x.com&password=secreta"));
    expect(r.status).toBe(302);
    expect(r.headers.get("location")).toBe("/panel/emails/e1?m=mailboxes");
    expect(await (await app.request("/panel/emails/e1?m=mailboxes")).text()).toContain("hola@x.com");
  });

  it("crear reenviador y verlo (?m=forwarders)", async () => {
    const app = makeApp();
    await app.request("/panel/emails/e1/forwarders", form("from=v@x.com&to=g@gmail.com"));
    const html = await (await app.request("/panel/emails/e1?m=forwarders")).text();
    expect(html).toContain("Reenviadores (1)");
    expect(html).toContain("v@x.com");
  });

  it("crear alias y verlo (?m=aliases)", async () => {
    const app = makeApp();
    await app.request("/panel/emails/e1/aliases", form("alias=info@x.com&target=hola@x.com"));
    const html = await (await app.request("/panel/emails/e1?m=aliases")).text();
    expect(html).toContain("Alias (1)");
    expect(html).toContain("info@x.com");
  });

  it("servicio de correo fuera de alcance → 404", async () => {
    const res = await makeApp().request("/panel/emails/nope");
    expect(res.status).toBe(404);
  });
});
