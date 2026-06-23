/**
 * Pasarela MercadoPago (Checkout Pro): `charge` crea una preferencia y devuelve
 * `redirectUrl` (init_point) donde el cliente paga; el pago se confirma por
 * webhook (`parseWebhook` consulta el pago y mapea a paid/failed/pending).
 *
 * El más fácil para persona natural/profesional con negocio en LatAm (D-010).
 * `fetchFn` inyectable para testear sin la API real.
 */
import type { Gateway } from "@paneli/core";
import type { FetchFn } from "../agent/client";

const BASE = "https://api.mercadopago.com";

export interface MercadoPagoOptions {
  accessToken: string;
  fetchFn?: FetchFn;
  backUrls?: { success?: string; failure?: string; pending?: string };
}

export function mercadopagoGateway(opts: MercadoPagoOptions): Gateway {
  const fetchFn = opts.fetchFn ?? fetch;
  const headers = () => ({ Authorization: `Bearer ${opts.accessToken}`, "Content-Type": "application/json" });

  const mp = async <T>(path: string, method: string, body?: unknown): Promise<T> => {
    const init = body === undefined
      ? { method, headers: headers() }
      : { method, headers: headers(), body: JSON.stringify(body) };
    const res = await fetchFn(`${BASE}${path}`, init);
    if (!res.ok) throw new Error(`MercadoPago ${method} ${path} → ${res.status}`);
    return (await res.json()) as T;
  };

  return {
    kind: "mercadopago",

    async charge(input) {
      const pref = await mp<{ id: string; init_point: string }>("/checkout/preferences", "POST", {
        items: [{ title: `Factura ${input.invoiceId}`, quantity: 1, unit_price: input.amount, currency_id: input.currency }],
        external_reference: input.invoiceId,
        ...(opts.backUrls ? { back_urls: opts.backUrls } : {}),
      });
      return { txnId: pref.id, status: "pending", redirectUrl: pref.init_point };
    },

    async refund(txnId) {
      await mp(`/v1/payments/${txnId}/refunds`, "POST", {});
    },

    async parseWebhook(req) {
      const body = (req ?? {}) as { type?: string; action?: string; data?: { id?: string } };
      const isPayment = body.type === "payment" || (body.action ?? "").startsWith("payment");
      const paymentId = body.data?.id;
      if (!isPayment || !paymentId) return { type: "ignored" };

      const p = await mp<{ id: number; status: string; external_reference?: string }>(`/v1/payments/${paymentId}`, "GET");
      const status = p.status === "approved" ? "paid" : p.status === "rejected" ? "failed" : "pending";
      const out: { type: string; invoiceId?: string; txnId?: string; status?: string } = {
        type: "payment",
        txnId: String(p.id),
        status,
      };
      if (p.external_reference) out.invoiceId = p.external_reference;
      return out;
    },
  };
}
