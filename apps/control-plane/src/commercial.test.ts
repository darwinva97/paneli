import { describe, it, expect } from "vitest";
import { TenantTree } from "@paneli/core";
import { createApp, type Repo, type PlanView, type InvoiceView } from "./app";

const tree = new TenantTree([{ id: "owner", parentId: null }]);

function makeApp(role = "owner_admin") {
  const calls: {
    create?: { name: string; price: number; entitlements: { serviceType: string; limits: Record<string, number> }[] };
    subscribe?: { sellerTenantId: string; customerId: string; planId: string };
    pay?: string;
  } = {};
  const plans: PlanView[] = [
    { id: "p1", name: "Negocio", price: 49, currency: "PEN", billingCycle: "monthly", entitlements: [{ serviceType: "web", limits: { sites: 3 } }] },
  ];
  const invoices: InvoiceView[] = [{ id: "i1", amount: 49, currency: "PEN", status: "open", subscriptionId: "s1" }];
  const repo: Repo = {
    async listSubscriptions() {
      return [];
    },
  };
  const app = createApp({
    version: "test",
    getTree: async () => tree,
    getActor: () => ({ userId: "u", tenantId: "owner", role }),
    getSessionActor: async () => ({ userId: "u", tenantId: "owner", role }),
    repo,
    listPlans: async () => plans,
    createPlan: async (input) => {
      calls.create = { name: input.name, price: input.price, entitlements: input.entitlements };
      return "p2";
    },
    subscribePlan: async (input) => {
      calls.subscribe = input;
      return { subscriptionId: "s2", invoiceId: "i2" };
    },
    listInvoices: async () => invoices,
    payInvoice: async (id) => {
      calls.pay = id;
      return true;
    },
  });
  return { app, calls };
}

const form = (body: string) => ({
  method: "POST",
  headers: { "content-type": "application/x-www-form-urlencoded" },
  body,
});

describe("control-plane / Comercial (rutas)", () => {
  it("owner ve planes; un customer es redirigido", async () => {
    expect((await makeApp("owner_admin").app.request("/panel/plans")).status).toBe(200);
    const cust = await makeApp("customer").app.request("/panel/plans");
    expect(cust.status).toBe(302);
    expect(cust.headers.get("location")).toBe("/panel");
  });

  it("crear plan parsea entitlements (capacidad + límite)", async () => {
    const { app, calls } = makeApp("owner_admin");
    await app.request(
      "/panel/plans",
      form("name=Pro&price=99&currency=USD&billingCycle=monthly&cap_web=on&limit_web=10&cap_email=on&limit_email=5"),
    );
    expect(calls.create?.name).toBe("Pro");
    expect(calls.create?.price).toBe(99);
    expect(calls.create?.entitlements.find((e) => e.serviceType === "web")?.limits.sites).toBe(10);
    expect(calls.create?.entitlements.find((e) => e.serviceType === "email")?.limits.mailboxes).toBe(5);
  });

  it("contratar llama a subscribePlan y redirige a facturas", async () => {
    const { app, calls } = makeApp("owner_admin");
    const res = await app.request("/panel/plans/p1/subscribe", form(""));
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/panel/invoices");
    expect(calls.subscribe).toEqual({ sellerTenantId: "owner", customerId: "u", planId: "p1" });
  });

  it("facturas: lista y marca pagada las abiertas", async () => {
    const { app, calls } = makeApp("owner_admin");
    const list = await app.request("/panel/invoices");
    expect(await list.text()).toContain("Marcar pagada");
    await app.request("/panel/invoices/i1/pay", form(""));
    expect(calls.pay).toBe("i1");
  });
});
