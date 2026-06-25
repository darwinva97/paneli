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
  it("WEB_SUBMODULES: todos los submódulos del módulo Sitios web están listos", () => {
    const ready = (k: string) => WEB_SUBMODULES.find((s) => s.key === k)?.ready;
    for (const k of ["sites", "apps", "databases", "files", "dns", "ssl", "advanced"]) expect(ready(k)).toBe(true);
  });

  it("managementCapabilities refleja solo las capacidades implementadas", () => {
    const withSites: ManagementDriver = { id: "agent:web", serviceType: "web", sites: fakeSites };
    const empty: ManagementDriver = { id: "x", serviceType: "web" };
    expect(managementCapabilities(withSites)).toEqual(["sites"]);
    expect(managementCapabilities(empty)).toEqual([]);
  });
});
