/**
 * Capacidad `SslOps` del driver `agent:web`: certificados TLS/SSL (AutoSSL) de la
 * cuenta, contra el agente del Nodo (docs/08 slice 5).
 */
import type { SslOps, SslCertificate } from "@paneli/core";
import { agentRequest, type FetchFn } from "../agent/client";

const base = (ref: string) => `/clients/${encodeURIComponent(ref)}/ssl`;

export function agentWebSslOps(fetchFn?: FetchFn): SslOps {
  return {
    listCertificates: (ctx, ref) => agentRequest<SslCertificate[]>(ctx, base(ref), "GET", undefined, fetchFn),
    issueCertificate: (ctx, ref, domain) => agentRequest<SslCertificate>(ctx, base(ref), "POST", { domain }, fetchFn),
  };
}
