import { describe, it, expect } from "vitest";
import { managementCapabilities } from "@paneli/core";
import { agentWebManagement, demoWebManagement } from "./web-management";

describe("web ManagementDriver (composición)", () => {
  it("la variante agente expone sites + databases + files", () => {
    expect(managementCapabilities(agentWebManagement())).toEqual(["sites", "files", "databases"]);
  });

  it("la variante demo expone las mismas capacidades", () => {
    expect(managementCapabilities(demoWebManagement())).toEqual(["sites", "files", "databases"]);
  });
});
