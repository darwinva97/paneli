import { describe, it, expect } from "vitest";
import {
  WEB_SUBMODULES, managementCapabilities, type ManagementDriver, type SiteOps,
} from "./management";

const fakeSites: SiteOps = {
  listSites: async () => [],
  createSite: async (_c, _r, i) => ({ id: "s1", domain: i.domain }),
  deleteSite: async () => {},
};

describe("management — superficie de operaciones (D-012)", () => {
  it("WEB_SUBMODULES: Sitios/BD/Archivos listos; DNS aún pendiente", () => {
    const ready = (k: string) => WEB_SUBMODULES.find((s) => s.key === k)?.ready;
    expect(ready("sites")).toBe(true);
    expect(ready("databases")).toBe(true);
    expect(ready("files")).toBe(true);
    expect(ready("dns")).toBe(false); // llega en el slice 4
  });

  it("managementCapabilities refleja solo las capacidades implementadas", () => {
    const withSites: ManagementDriver = { id: "agent:web", serviceType: "web", sites: fakeSites };
    const empty: ManagementDriver = { id: "x", serviceType: "web" };
    expect(managementCapabilities(withSites)).toEqual(["sites"]);
    expect(managementCapabilities(empty)).toEqual([]);
  });
});
