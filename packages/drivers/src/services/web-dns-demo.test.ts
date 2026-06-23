import { describe, it, expect } from "vitest";
import { demoDnsOps } from "./web-dns-demo";

const ctx = { agentUrl: "", agentToken: "" };

describe("demoDnsOps (in-memory)", () => {
  it("crear (con TTL por defecto), listar y borrar registros", async () => {
    const ops = demoDnsOps();
    const r = await ops.createRecord(ctx, "acct", { type: "A", name: "@", value: "1.2.3.4" });
    expect(r.ttl).toBe(3600);
    expect(r.priority).toBe(0);
    expect(await ops.listRecords(ctx, "acct")).toHaveLength(1);
    await ops.deleteRecord(ctx, "acct", r.id);
    expect(await ops.listRecords(ctx, "acct")).toEqual([]);
  });
});
