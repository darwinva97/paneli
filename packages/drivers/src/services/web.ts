/**
 * Driver `agent:web`: provisiona la capacidad de hosting web de un cliente en un
 * Node, reusando el agente de Bezenti (POST /clients crea el usuario Linux + app
 * Unit + BD base). El cliente luego crea sitios dentro de su cuota.
 */
import type { ServiceDriver } from "@paneli/core";
import { agentRequest, type FetchFn } from "../agent/client";

export function agentWebDriver(fetchFn?: FetchFn): ServiceDriver {
  return {
    id: "agent:web",
    serviceType: "web",
    async provision(ctx, spec) {
      const r = await agentRequest<Record<string, unknown>>(ctx, "/clients", "POST", spec, fetchFn);
      const fromResp = r["externalRef"];
      const externalRef =
        typeof fromResp === "string" ? fromResp : String((spec as Record<string, unknown>)["id"] ?? "");
      return { externalRef, connection: r };
    },
    async deprovision(ctx, externalRef) {
      await agentRequest(ctx, `/clients/${encodeURIComponent(externalRef)}`, "DELETE", undefined, fetchFn);
    },
  };
}
