import { describe, it, expect, vi } from "vitest";
import { executePlan, type ExecutorHandlers } from "./executor";
import type { PlacedProvisionItem } from "./orchestration";

const nodeItem: PlacedProvisionItem = {
  serviceType: "web",
  driver: "agent:web",
  mode: "agent",
  placement: { kind: "node", nodeId: "n1" },
};
const managedItem: PlacedProvisionItem = {
  serviceType: "object-storage",
  driver: "managed:r2",
  mode: "managed",
  placement: { kind: "managed", driver: "managed:r2" },
};
const autoscaleItem: PlacedProvisionItem = {
  serviceType: "web",
  driver: "agent:web",
  mode: "agent",
  placement: { kind: "needs-autoscale", region: "sa-east", reason: "x" },
};

const handlers = (): ExecutorHandlers => ({
  onNode: vi.fn(async () => ({ externalRef: "ext-node" })),
  onManaged: vi.fn(async () => ({ externalRef: "ext-managed" })),
  onDedicated: vi.fn(async () => ({ externalRef: "ext-ded", nodeId: "newvps" })),
  onAutoscale: vi.fn(async () => ({ externalRef: "ext-as", nodeId: "newpool" })),
});

describe("executePlan", () => {
  it("placement node → onNode, recurso activo con nodeId", async () => {
    const h = handlers();
    const res = await executePlan([nodeItem], h);
    expect(h.onNode).toHaveBeenCalledWith(nodeItem, "n1");
    expect(res[0]).toEqual({ serviceType: "web", driver: "agent:web", status: "active", externalRef: "ext-node", nodeId: "n1" });
  });

  it("placement managed → onManaged, sin nodeId", async () => {
    const h = handlers();
    const res = await executePlan([managedItem], h);
    expect(h.onManaged).toHaveBeenCalledOnce();
    expect(res[0]).toMatchObject({ status: "active", externalRef: "ext-managed" });
    expect(res[0]?.nodeId).toBeUndefined();
  });

  it("placement needs-autoscale → onAutoscale con la región", async () => {
    const h = handlers();
    await executePlan([autoscaleItem], h);
    expect(h.onAutoscale).toHaveBeenCalledWith(autoscaleItem, "sa-east");
  });

  it("aísla fallos: si un item lanza, los demás continúan", async () => {
    const h = handlers();
    h.onManaged = vi.fn(async () => {
      throw new Error("boom");
    });
    const res = await executePlan([nodeItem, managedItem], h);
    expect(res[0]?.status).toBe("active");
    expect(res[1]?.status).toBe("error");
    expect(res[1]?.error).toContain("boom");
  });
});
