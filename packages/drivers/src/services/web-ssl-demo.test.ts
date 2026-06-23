import { describe, it, expect } from "vitest";
import { demoSslOps } from "./web-ssl-demo";

const ctx = { agentUrl: "", agentToken: "" };

describe("demoSslOps (in-memory)", () => {
  it("emitir y listar; reemitir el mismo dominio no duplica", async () => {
    const ops = demoSslOps();
    await ops.issueCertificate(ctx, "acct", "a.com");
    await ops.issueCertificate(ctx, "acct", "a.com");
    const certs = await ops.listCertificates(ctx, "acct");
    expect(certs).toHaveLength(1);
    expect(certs[0]?.active).toBe(true);
  });
});
