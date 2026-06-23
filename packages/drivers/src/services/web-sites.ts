/**
 * Capacidad `SiteOps` del driver `agent:web`: operar los sitios DENTRO de una
 * cuenta de hosting ya provisionada, contra el agente Go del Nodo (docs/08, D-012).
 * Endpoints: GET/POST /clients/:ref/sites, DELETE /clients/:ref/sites/:id.
 */
import type { ManagementDriver, SiteOps, Website } from "@paneli/core";
import { agentRequest, type FetchFn } from "../agent/client";

const base = (ref: string) => `/clients/${encodeURIComponent(ref)}/sites`;

export function agentWebSiteOps(fetchFn?: FetchFn): SiteOps {
  return {
    listSites: (ctx, ref) => agentRequest<Website[]>(ctx, base(ref), "GET", undefined, fetchFn),
    createSite: (ctx, ref, input) => agentRequest<Website>(ctx, base(ref), "POST", input, fetchFn),
    async deleteSite(ctx, ref, siteId) {
      await agentRequest(ctx, `${base(ref)}/${encodeURIComponent(siteId)}`, "DELETE", undefined, fetchFn);
    },
  };
}

/** ManagementDriver de `web` vía agente (de momento solo la capacidad `sites`). */
export function agentWebManagement(fetchFn?: FetchFn): ManagementDriver {
  return { id: "agent:web", serviceType: "web", sites: agentWebSiteOps(fetchFn) };
}
