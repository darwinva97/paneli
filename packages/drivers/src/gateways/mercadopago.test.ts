import { describe, it, expect, vi } from "vitest";
import { mercadopagoGateway } from "./mercadopago";

const gw = (fetchFn: ReturnType<typeof vi.fn>) =>
  mercadopagoGateway({ accessToken: "TEST-token", fetchFn });

describe("mercadopagoGateway", () => {
  it("kind = mercadopago", () => {
    expect(gw(vi.fn()).kind).toBe("mercadopago");
  });

  it("charge crea una preferencia y devuelve redirectUrl (pending)", async () => {
    const fetchFn = vi.fn(async () =>
      new Response(JSON.stringify({ id: "pref-1", init_point: "https://mp/checkout/pref-1" }), { status: 200 }),
    );
    const r = await gw(fetchFn).charge({ amount: 49, currency: "PEN", customerRef: "u1", invoiceId: "inv1" });

    const [url, init] = fetchFn.mock.calls[0]!;
    expect(url).toBe("https://api.mercadopago.com/checkout/preferences");
    expect(init.method).toBe("POST");
    expect(init.headers.Authorization).toBe("Bearer TEST-token");
    const body = JSON.parse(init.body);
    expect(body.external_reference).toBe("inv1");
    expect(body.items[0].unit_price).toBe(49);
    expect(body.items[0].currency_id).toBe("PEN");
    expect(r).toEqual({ txnId: "pref-1", status: "pending", redirectUrl: "https://mp/checkout/pref-1" });
  });

  it("parseWebhook de pago aprobado → paid con invoiceId (external_reference)", async () => {
    const fetchFn = vi.fn(async () =>
      new Response(JSON.stringify({ id: 123, status: "approved", external_reference: "inv1" }), { status: 200 }),
    );
    const r = await gw(fetchFn).parseWebhook({ type: "payment", data: { id: "123" } });

    expect(fetchFn.mock.calls[0]![0]).toBe("https://api.mercadopago.com/v1/payments/123");
    expect(r).toEqual({ type: "payment", invoiceId: "inv1", txnId: "123", status: "paid" });
  });

  it("pago rechazado → failed", async () => {
    const fetchFn = vi.fn(async () =>
      new Response(JSON.stringify({ id: 9, status: "rejected", external_reference: "inv2" }), { status: 200 }),
    );
    const r = await gw(fetchFn).parseWebhook({ type: "payment", data: { id: "9" } });
    expect(r).toMatchObject({ status: "failed", invoiceId: "inv2" });
  });

  it("webhook no-pago se ignora sin llamar a la API", async () => {
    const fetchFn = vi.fn();
    const r = await gw(fetchFn).parseWebhook({ type: "plan", data: {} });
    expect(r).toEqual({ type: "ignored" });
    expect(fetchFn).not.toHaveBeenCalled();
  });
});
