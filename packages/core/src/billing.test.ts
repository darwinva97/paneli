import { describe, it, expect } from "vitest";
import { buildInvoice, prorate, DUNNING_DAYS } from "./billing";

describe("buildInvoice", () => {
  it("solo plan", () => {
    const inv = buildInvoice({ name: "Negocio", price: 49, currency: "PEN" });
    expect(inv).toEqual({
      currency: "PEN",
      lines: [{ description: "Negocio", amount: 49 }],
      total: 49,
    });
  });

  it("plan + complementos (con cantidad)", () => {
    const inv = buildInvoice({ name: "Negocio", price: 49, currency: "PEN" }, [
      { name: "Buzón extra", price: 5, qty: 3 },
      { name: "IP dedicada", price: 10, qty: 1 },
    ]);
    expect(inv.total).toBe(74); // 49 + 15 + 10
    expect(inv.lines).toHaveLength(3);
  });

  it("redondea a 2 decimales", () => {
    const inv = buildInvoice({ name: "P", price: 0.1, currency: "PEN" }, [
      { name: "x", price: 0.2, qty: 1 },
    ]);
    expect(inv.total).toBe(0.3);
  });
});

describe("prorate", () => {
  it("media periodo", () => {
    expect(prorate(30, 30, 15)).toBe(15);
  });
  it("clamp a [0,1]", () => {
    expect(prorate(30, 30, 99)).toBe(30);
    expect(prorate(30, 30, -5)).toBe(0);
  });
  it("periodo inválido → 0", () => {
    expect(prorate(30, 0, 10)).toBe(0);
  });
});

describe("DUNNING_DAYS", () => {
  it("calendario de reintentos creciente", () => {
    expect(DUNNING_DAYS).toEqual([1, 3, 7]);
  });
});
