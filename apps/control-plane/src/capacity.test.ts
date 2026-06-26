import { describe, it, expect } from "vitest";
import { TenantTree } from "@paneli/core";
import { createApp, type Repo } from "./app";

const tree = new TenantTree([{ id: "owner", parentId: null }]);
const repo: Repo = { async listSubscriptions() { return []; } };

function makeApp(role = "owner_admin") {
  return createApp({
    version: "test",
    getTree: async () => tree,
    getActor: () => ({ userId: "u", tenantId: "owner", role }),
    getSessionActor: async () => ({ userId: "u", tenantId: "owner", role }),
    repo,
  });
}

describe("control-plane / capacidad y precios (ruta)", () => {
  it("admin ve el catálogo con precios y capacidad", async () => {
    const res = await makeApp("owner_admin").request("/panel/capacity");
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("Hetzner");
    expect(html).toContain("Costo/cliente");
  });

  it("un customer no accede (redirige a /panel)", async () => {
    const res = await makeApp("customer").request("/panel/capacity");
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/panel");
  });

  it("los supuestos por query recalculan (clientes por vCPU)", async () => {
    const html = await (await makeApp("owner_admin").request("/panel/capacity?ram=512&disk=5&cpc=2")).text();
    expect(html).toContain('value="2"'); // clientsPerVcpu aplicado
    expect(html).toContain('value="512"'); // reserva RAM aplicada
  });

  it("clampa supuestos fuera de rango", async () => {
    const html = await (await makeApp("owner_admin").request("/panel/capacity?cpc=9999")).text();
    expect(html).toContain('value="50"'); // clientsPerVcpu clampado al máximo
  });
});
