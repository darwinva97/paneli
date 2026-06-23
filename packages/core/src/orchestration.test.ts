import { describe, it, expect } from "vitest";
import { planProvisioning } from "./orchestration";
import { computeEffectiveEntitlements } from "./entitlements";
import type { NodeCandidate } from "./placement";

const webNode: NodeCandidate = {
  id: "w1",
  region: "sa-east",
  capabilities: ["web"],
  freeDiskMb: 50000,
  freeRamMb: 8000,
};

describe("planProvisioning (plan + placement)", () => {
  it("compone: web→node del pool, object-storage→managed", () => {
    const eff = computeEffectiveEntitlements([
      { serviceType: "web", limits: { sites: 1 } },
      { serviceType: "object-storage", limits: { buckets: 1 } },
    ]);
    const plan = planProvisioning(eff, [webNode], { preferredRegion: "sa-east" });
    expect(plan).toEqual([
      {
        serviceType: "object-storage",
        driver: "managed:r2",
        mode: "managed",
        placement: { kind: "managed", driver: "managed:r2" },
      },
      {
        serviceType: "web",
        driver: "agent:web",
        mode: "agent",
        placement: { kind: "node", nodeId: "w1" },
      },
    ]);
  });

  it("si no hay node capaz para web → needs-autoscale en ese item", () => {
    const eff = computeEffectiveEntitlements([{ serviceType: "web", limits: { sites: 1 } }]);
    const plan = planProvisioning(eff, [], { preferredRegion: "sa-east" });
    expect(plan[0]?.placement).toMatchObject({ kind: "needs-autoscale", region: "sa-east" });
  });

  it("respeta needs por tipo de servicio (capacidad insuficiente → autoscale)", () => {
    const eff = computeEffectiveEntitlements([{ serviceType: "web", limits: { sites: 1 } }]);
    const plan = planProvisioning(eff, [webNode], { needs: { web: { diskMb: 999999 } } });
    expect(plan[0]?.placement.kind).toBe("needs-autoscale");
  });
});
