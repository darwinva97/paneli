import { describe, it, expect } from "vitest";
import { managementCapabilities } from "@paneli/core";
import { agentWebManagement, demoWebManagement } from "./web-management";

describe("web ManagementDriver (composición)", () => {
  it("la variante agente expone todo el loop de hosting compartido", () => {
    expect(managementCapabilities(agentWebManagement())).toEqual(["sites", "apps", "files", "databases", "dns", "ssl"]);
  });

  it("la variante demo expone las mismas capacidades", () => {
    expect(managementCapabilities(demoWebManagement())).toEqual(["sites", "apps", "files", "databases", "dns", "ssl"]);
  });
});
