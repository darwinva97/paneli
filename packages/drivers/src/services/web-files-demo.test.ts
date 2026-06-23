import { describe, it, expect } from "vitest";
import { demoFileOps } from "./web-files-demo";

const ctx = { agentUrl: "", agentToken: "" };

describe("demoFileOps (in-memory)", () => {
  it("fileManagerUrl vacío en modo demo", () => {
    expect(demoFileOps().fileManagerUrl(ctx, "acct")).toBe("");
  });

  it("cuentas FTP: crear, listar y borrar", async () => {
    const ops = demoFileOps();
    expect(await ops.listFtpAccounts(ctx, "acct")).toEqual([]);
    const a = await ops.createFtpAccount(ctx, "acct", { username: "u1", password: "x" });
    expect(a).toEqual({ username: "u1", homedir: "/" });
    expect(await ops.listFtpAccounts(ctx, "acct")).toHaveLength(1);
    await ops.deleteFtpAccount(ctx, "acct", "u1");
    expect(await ops.listFtpAccounts(ctx, "acct")).toEqual([]);
  });
});
