/**
 * `SiteOps` in-memory para demo/dev: permite que el panel sea clickeable EN VIVO
 * sin un Nodo/agente real (estado por proceso/isolate). El path real es
 * `agentWebSiteOps`. Útil mientras no hay un Nodo asignado al Recurso (docs/08).
 */
import type { SiteOps, Website } from "@paneli/core";

export function demoSiteOps(seed?: Record<string, Website[]>): SiteOps {
  const store = new Map<string, Website[]>(
    Object.entries(seed ?? {}).map(([k, v]) => [k, [...v]] as [string, Website[]]),
  );
  let n = 0;
  return {
    async listSites(_ctx, ref) {
      return store.get(ref) ?? [];
    },
    async createSite(_ctx, ref, input) {
      const site: Website = { id: `demo-${++n}`, domain: input.domain, kind: "php", ssl: false };
      store.set(ref, [...(store.get(ref) ?? []), site]);
      return site;
    },
    async deleteSite(_ctx, ref, siteId) {
      store.set(ref, (store.get(ref) ?? []).filter((s) => s.id !== siteId));
    },
  };
}
