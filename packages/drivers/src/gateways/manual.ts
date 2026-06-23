/**
 * Pasarela `manual` (D-010, día 1): no integra ningún proveedor. El cobro queda
 * PENDIENTE; el admin lo confirma al recibir Yape/PLIN/transferencia/efectivo.
 * Permite vender sin integrar nada.
 */
import type { Gateway } from "@paneli/core";

export function manualGateway(): Gateway {
  return {
    kind: "manual",
    async charge(input) {
      return { txnId: `manual:${input.invoiceId}`, status: "pending" };
    },
    async refund() {
      // Sin pasarela: el reembolso lo gestiona el admin fuera del sistema.
    },
    async parseWebhook() {
      return { type: "none" };
    },
  };
}
