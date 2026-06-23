import { describe, it, expect } from "vitest";
import { demoSiteOps } from "./web-sites-demo";

const ctx = { agentUrl: "", agentToken: "" };

describe("demoSiteOps (in-memory)", () => {
  it("crea, lista y borra sitios por cuenta", async () => {
    const ops = demoSiteOps();
    expect(await ops.listSites(ctx, "acct")).toEqual([]);
    const s = await ops.createSite(ctx, "acct", { domain: "x.com" });
    expect(s.domain).toBe("x.com");
    expect(await ops.listSites(ctx, "acct")).toHaveLength(1);
    await ops.deleteSite(ctx, "acct", s.id);
    expect(await ops.listSites(ctx, "acct")).toEqual([]);
  });

  it("respeta el seed inicial y aísla por cuenta", async () => {
    const ops = demoSiteOps({ acct: [{ id: "s1", domain: "seed.com" }] });
    expect(await ops.listSites(ctx, "acct")).toHaveLength(1);
    expect(await ops.listSites(ctx, "otra")).toEqual([]);
  });
});
