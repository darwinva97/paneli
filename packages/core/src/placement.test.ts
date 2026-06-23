import { describe, it, expect } from "vitest";
import { placeResource, type NodeCandidate, type PlacementRequest } from "./placement";

const node = (over: Partial<NodeCandidate>): NodeCandidate => ({
  id: "n1",
  region: "sa-east",
  capabilities: ["web"],
  freeDiskMb: 50000,
  freeRamMb: 8000,
  ...over,
});

describe("placeResource — modo del driver", () => {
  it("managed → provisiona por proveedor gestionado, sin node", () => {
    const req: PlacementRequest = { serviceType: "object-storage", driver: "managed:r2" };
    expect(placeResource(req, [])).toEqual({ kind: "managed", driver: "managed:r2" });
  });

  it("provider:vps → crea un VPS dedicado", () => {
    const req: PlacementRequest = { serviceType: "vps", driver: "provider:vps" };
    expect(placeResource(req, [])).toEqual({ kind: "dedicated", driver: "provider:vps" });
  });
});

describe("placeResource — modo agent (pool compartido)", () => {
  const webReq: PlacementRequest = {
    serviceType: "web",
    driver: "agent:web",
    preferredRegion: "sa-east",
    needs: { diskMb: 10000 },
  };

  it("coloca en un node con capability y capacidad", () => {
    const res = placeResource(webReq, [node({ id: "n1" })]);
    expect(res).toEqual({ kind: "node", nodeId: "n1" });
  });

  it("needs-autoscale si ningún node ofrece la capability", () => {
    const res = placeResource(webReq, [node({ capabilities: ["email"] })]);
    expect(res).toMatchObject({ kind: "needs-autoscale", region: "sa-east" });
  });

  it("needs-autoscale si hay capability pero sin capacidad de disco", () => {
    const res = placeResource(webReq, [node({ freeDiskMb: 1000 })]);
    expect(res).toMatchObject({ kind: "needs-autoscale" });
  });

  it("prefiere un node en la región preferida", () => {
    const res = placeResource(webReq, [
      node({ id: "other", region: "us-east", freeDiskMb: 99999 }),
      node({ id: "local", region: "sa-east", freeDiskMb: 20000 }),
    ]);
    expect(res).toEqual({ kind: "node", nodeId: "local" });
  });

  it("a igualdad de región, elige el de más disco libre (balanceo)", () => {
    const res = placeResource(webReq, [
      node({ id: "small", freeDiskMb: 15000 }),
      node({ id: "big", freeDiskMb: 45000 }),
    ]);
    expect(res).toEqual({ kind: "node", nodeId: "big" });
  });

  it("si no hay node en la región preferida, cae a otra región (instantáneo > autoscale)", () => {
    const res = placeResource(webReq, [node({ id: "cross", region: "us-east" })]);
    expect(res).toEqual({ kind: "node", nodeId: "cross" });
  });
});
