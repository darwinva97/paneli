import { describe, it, expect } from "vitest";
import { TenantTree } from "@paneli/core";
import { createApp, type Repo, type InfraNode } from "./app";

const tree = new TenantTree([{ id: "owner", parentId: null }]);

function makeApp(role = "owner_admin") {
  const calls: {
    create?: { name: string; capabilities: string[] };
    attach?: [string, string];
    ping?: string;
  } = {};
  const nodes: InfraNode[] = [
    { id: "n1", name: "nodo-1", region: "sa", agentUrl: "https://n1", status: "unknown", capabilities: ["web"] },
  ];
  const repo: Repo = {
    async listSubscriptions() {
      return [];
    },
    async listWebResources(ids) {
      return ids.includes("owner") ? [{ id: "r1", label: "acct", status: "active" }] : [];
    },
  };
  const app = createApp({
    version: "test",
    getTree: async () => tree,
    getActor: () => ({ userId: "u", tenantId: "owner", role }),
    getSessionActor: async () => ({ userId: "u", tenantId: "owner", role }),
    repo,
    listNodes: async () => nodes,
    createNode: async (input) => {
      calls.create = { name: input.name, capabilities: input.capabilities };
      return "n2";
    },
    deleteNode: async () => {},
    attachNode: async (rid, nid) => {
      calls.attach = [rid, nid];
      return true;
    },
    pingNode: async (id) => {
      calls.ping = id;
      return "online";
    },
  });
  return { app, calls };
}

const form = (body: string) => ({
  method: "POST",
  headers: { "content-type": "application/x-www-form-urlencoded" },
  body,
});

describe("control-plane / Infraestructura (rutas)", () => {
  it("owner ve la página de infra con sus nodos", async () => {
    const res = await makeApp("owner_admin").app.request("/panel/infra");
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("nodo-1");
    expect(html).toContain("Registrar un nodo");
  });

  it("un customer es redirigido (no es admin)", async () => {
    const res = await makeApp("customer").app.request("/panel/infra");
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/panel");
  });

  it("registrar nodo llama a createNode con las capacidades marcadas", async () => {
    const { app, calls } = makeApp("owner_admin");
    const res = await app.request("/panel/infra/nodes", form("name=n&agentUrl=https://x&agentToken=t&cap_web=on&cap_db=on"));
    expect(res.status).toBe(302);
    expect(calls.create?.name).toBe("n");
    expect(calls.create?.capabilities.slice().sort()).toEqual(["db", "web"]);
  });

  it("atachar nodo a recurso llama a attachNode y redirige con mensaje", async () => {
    const { app, calls } = makeApp("owner_admin");
    const res = await app.request("/panel/infra/attach", form("resourceId=r1&nodeId=n1"));
    expect(res.status).toBe(302);
    expect(calls.attach).toEqual(["r1", "n1"]);
    expect(res.headers.get("location")).toContain("msg=");
  });

  it("ping llama a pingNode", async () => {
    const { app, calls } = makeApp("owner_admin");
    await app.request("/panel/infra/nodes/n1/ping", form(""));
    expect(calls.ping).toBe("n1");
  });
});
