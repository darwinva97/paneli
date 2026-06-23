import { describe, it, expect } from "vitest";
import { computeEffectiveEntitlements } from "./entitlements";
import { planResources } from "./provisioning";

describe("planResources", () => {
  it("un item por tipo de servicio incluido, con su driver default y su modo", () => {
    const eff = computeEffectiveEntitlements([
      { serviceType: "web", limits: { sites: 1 } },
      { serviceType: "email", limits: { mailboxes: 1 } },
      { serviceType: "object-storage", limits: { buckets: 1 } },
    ]);
    expect(planResources(eff)).toEqual([
      { serviceType: "email", driver: "agent:email", mode: "agent" },
      { serviceType: "object-storage", driver: "managed:r2", mode: "managed" },
      { serviceType: "web", driver: "agent:web", mode: "agent" },
    ]);
  });

  it("vacío si no hay entitlements", () => {
    expect(planResources({})).toEqual([]);
  });
});
