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
  it("WEB_SUBMODULES: Sitios está listo y Archivos es herramienta externa", () => {
    const sites = WEB_SUBMODULES.find((s) => s.key === "sites");
    const files = WEB_SUBMODULES.find((s) => s.key === "files");
    expect(sites?.ready).toBe(true);
    expect(sites?.cap).toBe("sites");
    expect(files?.external).toBe(true);
    expect(files?.ready).toBe(false); // llega en un slice posterior
  });

  it("managementCapabilities refleja solo las capacidades implementadas", () => {
    const withSites: ManagementDriver = { id: "agent:web", serviceType: "web", sites: fakeSites };
    const empty: ManagementDriver = { id: "x", serviceType: "web" };
    expect(managementCapabilities(withSites)).toEqual(["sites"]);
    expect(managementCapabilities(empty)).toEqual([]);
  });
});
