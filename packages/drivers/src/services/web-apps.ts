/**
 * Capacidad `AppOps` del driver `agent:web`: autoinstalador 1-click (WordPress,
 * WooCommerce, …) sobre la cuenta, contra el agente del Nodo (docs/08 slice 6).
 */
import type { AppOps, InstalledApp } from "@paneli/core";
import { agentRequest, type FetchFn } from "../agent/client";

const base = (ref: string) => `/clients/${encodeURIComponent(ref)}/apps`;

export function agentWebAppOps(fetchFn?: FetchFn): AppOps {
  return {
    listInstalled: (ctx, ref) => agentRequest<InstalledApp[]>(ctx, base(ref), "GET", undefined, fetchFn),
    install: (ctx, ref, input) => agentRequest<InstalledApp>(ctx, base(ref), "POST", input, fetchFn),
    async uninstall(ctx, ref, id) {
      await agentRequest(ctx, `${base(ref)}/${encodeURIComponent(id)}`, "DELETE", undefined, fetchFn);
    },
  };
}
