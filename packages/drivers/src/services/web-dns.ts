/**
 * Capacidad `DnsOps` del driver `agent:web`: editor de zona DNS de la cuenta,
 * contra el agente del Nodo (docs/08 slice 4).
 */
import type { DnsOps, DnsRecord } from "@paneli/core";
import { agentRequest, type FetchFn } from "../agent/client";

const base = (ref: string) => `/clients/${encodeURIComponent(ref)}/dns`;

export function agentWebDnsOps(fetchFn?: FetchFn): DnsOps {
  return {
    listRecords: (ctx, ref) => agentRequest<DnsRecord[]>(ctx, base(ref), "GET", undefined, fetchFn),
    createRecord: (ctx, ref, input) => agentRequest<DnsRecord>(ctx, base(ref), "POST", input, fetchFn),
    async deleteRecord(ctx, ref, recordId) {
      await agentRequest(ctx, `${base(ref)}/${encodeURIComponent(recordId)}`, "DELETE", undefined, fetchFn);
    },
  };
}
