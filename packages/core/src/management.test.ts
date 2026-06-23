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
  it("WEB_SUBMODULES: el loop de hosting compartido está listo; Avanzado pendiente", () => {
    const ready = (k: string) => WEB_SUBMODULES.find((s) => s.key === k)?.ready;
    for (const k of ["sites", "databases", "files", "dns", "ssl"]) expect(ready(k)).toBe(true);
    expect(ready("advanced")).toBe(false); // módulo posterior
  });

  it("managementCapabilities refleja solo las capacidades implementadas", () => {
    const withSites: ManagementDriver = { id: "agent:web", serviceType: "web", sites: fakeSites };
    const empty: ManagementDriver = { id: "x", serviceType: "web" };
    expect(managementCapabilities(withSites)).toEqual(["sites"]);
    expect(managementCapabilities(empty)).toEqual([]);
  });
});
