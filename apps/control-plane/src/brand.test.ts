import { describe, it, expect } from "vitest";
import { TenantTree } from "@paneli/core";
import { createApp, type Repo, type BrandInfo } from "./app";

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

const RESELLER: BrandInfo = {
  displayName: "Hosting Pepe",
  locale: "es",
  supportEmail: "soporte@pepe.com",
  panelDomain: "panel.pepe.com",
  logoUrl: "https://cdn.pepe.com/logo.png",
  primaryColor: "#ff5500",
};

/** App con marca resoluble por dominio (white-label v2). */
function makeDomainApp(byDomain: (host: string) => BrandInfo | null) {
  return createApp({
    version: "test",
    getTree: async () => tree,
    getActor: () => null, // el login no necesita sesión
    getSessionActor: async () => null,
    repo: { async listSubscriptions() { return []; } },
    resolveBrandByDomain: async (host) => byDomain(host),
  });
}

describe("control-plane / White-label v2 (dominio + diseño)", () => {
  it("resuelve la marca por el Host del panel y la aplica al login (pre-sesión)", async () => {
    const app = makeDomainApp((host) => (host === "panel.pepe.com" ? RESELLER : null));
    const html = await (await app.request("http://panel.pepe.com/panel/login")).text();
    expect(html).toContain("Hosting Pepe");
    expect(html).not.toContain("Paneli");
  });

  it("inyecta el color de marca como variable CSS", async () => {
    const app = makeDomainApp((host) => (host === "panel.pepe.com" ? RESELLER : null));
    const html = await (await app.request("http://panel.pepe.com/panel/login")).text();
    expect(html).toContain(":root{--brand:#ff5500}");
  });

  it("inyecta el logo en la cabecera", async () => {
    const app = makeDomainApp((host) => (host === "panel.pepe.com" ? RESELLER : null));
    const html = await (await app.request("http://panel.pepe.com/panel/login")).text();
    expect(html).toContain('<img src="https://cdn.pepe.com/logo.png"');
  });

  it("dominio desconocido → marca por defecto, sin inyección extra", async () => {
    const app = makeDomainApp(() => null);
    const html = await (await app.request("http://otro.com/panel/login")).text();
    expect(html).toContain("Paneli");
    // El STYLE trae el default `--brand:#2563eb`; sin inyección hay UNA sola ocurrencia.
    expect((html.match(/--brand:/g) || []).length).toBe(1);
  });

  it("ignora un color inválido (no lo inyecta en el <style>)", async () => {
    const app = makeDomainApp(() => ({ ...RESELLER, primaryColor: "rojo; } body{display:none}" }));
    const html = await (await app.request("http://panel.pepe.com/panel/login")).text();
    expect(html).not.toContain("body{display:none}");
  });
});
