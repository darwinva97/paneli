/**
 * `DnsOps` in-memory para demo/dev (sin Nodo real; estado por isolate).
 * El path real es `agentWebDnsOps`.
 */
import type { DnsOps, DnsRecord } from "@paneli/core";

export function demoDnsOps(seed?: Record<string, DnsRecord[]>): DnsOps {
  const store = new Map<string, DnsRecord[]>(
    Object.entries(seed ?? {}).map(([k, v]) => [k, [...v]] as [string, DnsRecord[]]),
  );
  let n = 0;
  return {
    async listRecords(_ctx, ref) {
      return store.get(ref) ?? [];
    },
    async createRecord(_ctx, ref, i) {
      const rec: DnsRecord = {
        id: `dns-${++n}`,
        type: i.type,
        name: i.name,
        value: i.value,
        ttl: i.ttl ?? 3600,
        priority: i.priority ?? 0,
      };
      store.set(ref, [...(store.get(ref) ?? []), rec]);
      return rec;
    },
    async deleteRecord(_ctx, ref, recordId) {
      store.set(ref, (store.get(ref) ?? []).filter((r) => r.id !== recordId));
    },
  };
}
