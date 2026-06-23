/**
 * `AppOps` in-memory para demo/dev (sin Nodo real; estado por isolate).
 * El path real es `agentWebAppOps`.
 */
import type { AppOps, InstalledApp } from "@paneli/core";

export function demoAppOps(seed?: Record<string, InstalledApp[]>): AppOps {
  const store = new Map<string, InstalledApp[]>(
    Object.entries(seed ?? {}).map(([k, v]) => [k, [...v]] as [string, InstalledApp[]]),
  );
  let n = 0;
  return {
    async listInstalled(_ctx, ref) {
      return store.get(ref) ?? [];
    },
    async install(_ctx, ref, i) {
      const app: InstalledApp = { id: `app-${++n}`, app: i.app, domain: i.domain, version: "latest", adminUrl: "" };
      store.set(ref, [...(store.get(ref) ?? []), app]);
      return app;
    },
    async uninstall(_ctx, ref, id) {
      store.set(ref, (store.get(ref) ?? []).filter((a) => a.id !== id));
    },
  };
}
