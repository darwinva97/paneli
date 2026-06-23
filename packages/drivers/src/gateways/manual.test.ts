import { describe, it, expect } from "vitest";
import { manualGateway } from "./manual";

describe("manualGateway", () => {
  it("kind = manual", () => {
    expect(manualGateway().kind).toBe("manual");
  });

  it("charge queda pendiente, referenciado por invoiceId", async () => {
    const r = await manualGateway().charge({ amount: 49, currency: "PEN", customerRef: "u1", invoiceId: "inv1" });
    expect(r).toEqual({ txnId: "manual:inv1", status: "pending" });
  });

  it("parseWebhook no aplica → none", async () => {
    expect(await manualGateway().parseWebhook({})).toEqual({ type: "none" });
  });
});
