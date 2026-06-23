/**
 * `DatabaseOps` in-memory para demo/dev (sin Nodo real; estado por isolate).
 * El path real es `agentWebDatabaseOps`.
 */
import type { DatabaseOps, Database } from "@paneli/core";

export function demoDatabaseOps(seed?: Record<string, Database[]>): DatabaseOps {
  const store = new Map<string, Database[]>(
    Object.entries(seed ?? {}).map(([k, v]) => [k, [...v]] as [string, Database[]]),
  );
  return {
    async listDatabases(_ctx, ref) {
      return store.get(ref) ?? [];
    },
    async createDatabase(_ctx, ref, input) {
      const db: Database = { name: input.name, user: input.user, sizeMb: 0 };
      store.set(ref, [...(store.get(ref) ?? []), db]);
      return db;
    },
    async deleteDatabase(_ctx, ref, name) {
      store.set(ref, (store.get(ref) ?? []).filter((d) => d.name !== name));
    },
    phpMyAdminUrl: () => "", // sin herramienta externa en modo demo
  };
}
