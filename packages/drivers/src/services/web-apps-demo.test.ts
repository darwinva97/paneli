import { describe, it, expect } from "vitest";
import { demoAppOps } from "./web-apps-demo";

const ctx = { agentUrl: "", agentToken: "" };

describe("demoAppOps (in-memory)", () => {
  it("instalar, listar y desinstalar", async () => {
    const ops = demoAppOps();
    const a = await ops.install(ctx, "acct", { app: "wordpress", domain: "x.com" });
    expect(a.version).toBe("latest");
    expect(await ops.listInstalled(ctx, "acct")).toHaveLength(1);
    await ops.uninstall(ctx, "acct", a.id);
    expect(await ops.listInstalled(ctx, "acct")).toEqual([]);
  });
});
