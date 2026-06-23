import { describe, it, expect, vi } from "vitest";
import { subscribeAndProvision, type SubscribeDeps, type LoadedPlan } from "./subscribe";

const plan: LoadedPlan = {
  id: "p1",
  tenantId: "t1",
  name: "Negocio",
  price: 49,
  currency: "PEN",
  entitlements: [
    { serviceType: "web", limits: { sites: 10, diskMb: 20000 } },
    { serviceType: "object-storage", limits: { buckets: 1, storageGb: 50 } },
  ],
};

const webNode = { id: "n1", region: "sa-east", capabilities: ["web"], freeDiskMb: 50000, freeRamMb: 8000 };

function deps(over: Partial<SubscribeDeps> = {}): SubscribeDeps {
  return {
    loadPlan: vi.fn(async () => plan),
    createSubscription: vi.fn(async () => ({ id: "sub1" })),
    saveEntitlements: vi.fn(async () => {}),
    createInvoice: vi.fn(async () => ({ id: "inv1" })),
    setSubscriptionStatus: vi.fn(async () => {}),
    candidates: vi.fn(async () => [webNode]),
    saveResources: vi.fn(async () => {}),
    gateway: {
      kind: "fake",
      charge: vi.fn(async () => ({ txnId: "t", status: "paid" as const })),
      refund: vi.fn(async () => {}),
      parseWebhook: vi.fn(async () => ({ type: "none" })),
    },
    provision: {
      onNode: vi.fn(async () => ({ externalRef: "ref-node" })),
      onManaged: vi.fn(async () => ({ externalRef: "ref-managed" })),
      onDedicated: vi.fn(async () => ({ externalRef: "ref-ded", nodeId: "v" })),
      onAutoscale: vi.fn(async () => ({ externalRef: "ref-as", nodeId: "p" })),
    },
    preferredRegion: "sa-east",
    ...over,
  };
}

describe("subscribeAndProvision", () => {
  it("pago OK: activa la suscripción y provisiona los recursos del plan", async () => {
    const d = deps();
    const res = await subscribeAndProvision(d, { tenantId: "t1", customerId: "u1", planId: "p1" });

    expect(res.status).toBe("active");
    expect(d.setSubscriptionStatus).toHaveBeenCalledWith("sub1", "active");
    // un recurso por tipo de servicio del plan (web en node, object-storage managed)
    expect(res.resources.map((r) => r.serviceType).sort()).toEqual(["object-storage", "web"]);
    expect(d.provision.onNode).toHaveBeenCalled();
    expect(d.provision.onManaged).toHaveBeenCalled();
    expect(d.saveResources).toHaveBeenCalledWith("sub1", res.resources);
  });

  it("cobro pendiente (manual): el alta queda pendiente y NO provisiona", async () => {
    const d = deps({
      gateway: {
        kind: "manual",
        charge: vi.fn(async () => ({ txnId: "manual:inv1", status: "pending" as const })),
        refund: vi.fn(async () => {}),
        parseWebhook: vi.fn(async () => ({ type: "none" })),
      },
    });
    const res = await subscribeAndProvision(d, { tenantId: "t1", customerId: "u1", planId: "p1" });

    expect(res.status).toBe("pending");
    expect(res.resources).toEqual([]);
    expect(d.setSubscriptionStatus).not.toHaveBeenCalled();
    expect(d.saveResources).not.toHaveBeenCalled();
  });

  it("siempre crea suscripción + factura antes de cobrar", async () => {
    const d = deps();
    await subscribeAndProvision(d, { tenantId: "t1", customerId: "u1", planId: "p1" });
    expect(d.createSubscription).toHaveBeenCalledOnce();
    expect(d.createInvoice).toHaveBeenCalledOnce();
  });
});
