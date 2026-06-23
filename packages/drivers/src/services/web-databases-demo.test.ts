import { describe, it, expect } from "vitest";
import { demoDatabaseOps } from "./web-databases-demo";

const ctx = { agentUrl: "", agentToken: "" };

describe("demoDatabaseOps (in-memory)", () => {
  it("crea, lista y borra bases por cuenta", async () => {
    const ops = demoDatabaseOps();
    expect(await ops.listDatabases(ctx, "acct")).toEqual([]);
    const db = await ops.createDatabase(ctx, "acct", { name: "wp", user: "wp", password: "x" });
    expect(db.name).toBe("wp");
    expect(await ops.listDatabases(ctx, "acct")).toHaveLength(1);
    await ops.deleteDatabase(ctx, "acct", "wp");
    expect(await ops.listDatabases(ctx, "acct")).toEqual([]);
  });

  it("phpMyAdminUrl vacío en modo demo (sin herramienta externa)", () => {
    expect(demoDatabaseOps().phpMyAdminUrl(ctx, "acct")).toBe("");
  });
});
