/**
 * `SslOps` in-memory para demo/dev (sin Nodo real; estado por isolate).
 * El path real es `agentWebSslOps`.
 */
import type { SslOps, SslCertificate } from "@paneli/core";

export function demoSslOps(seed?: Record<string, SslCertificate[]>): SslOps {
  const store = new Map<string, SslCertificate[]>(
    Object.entries(seed ?? {}).map(([k, v]) => [k, [...v]] as [string, SslCertificate[]]),
  );
  return {
    async listCertificates(_ctx, ref) {
      return store.get(ref) ?? [];
    },
    async issueCertificate(_ctx, ref, domain) {
      const cert: SslCertificate = { domain, active: true, issuer: "Demo CA", expiresAt: "" };
      const rest = (store.get(ref) ?? []).filter((c) => c.domain !== domain);
      store.set(ref, [...rest, cert]);
      return cert;
    },
  };
}
