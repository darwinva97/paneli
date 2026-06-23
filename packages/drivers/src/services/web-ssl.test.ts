import { describe, it, expect } from "vitest";
import { agentWebSslOps } from "./web-ssl";

const ctx = { agentUrl: "https://node.test", agentToken: "tok" };
type Seen = { url: string; init: { method?: string; body?: string } };
function fakeFetch(payload: unknown): { fetchFn: typeof fetch; seen: () => Seen } {
  let captured: Seen;
  const fetchFn = (async (url: string, init: Seen["init"]) => {
    captured = { url, init: init ?? {} };
    return new Response(JSON.stringify(payload), { status: 200 });
  }) as unknown as typeof fetch;
  return { fetchFn, seen: () => captured };
}

describe("agent:web SslOps", () => {
  it("listCertificates → GET al endpoint ssl", async () => {
    const { fetchFn, seen } = fakeFetch([{ domain: "a.com", active: true, issuer: "LE", expiresAt: "" }]);
    const certs = await agentWebSslOps(fetchFn).listCertificates(ctx, "acct1");
    expect(seen().url).toBe("https://node.test/clients/acct1/ssl");
    expect(certs[0]?.domain).toBe("a.com");
  });

  it("issueCertificate → POST con el dominio", async () => {
    const { fetchFn, seen } = fakeFetch({ domain: "b.com", active: true, issuer: "LE", expiresAt: "" });
    const cert = await agentWebSslOps(fetchFn).issueCertificate(ctx, "acct1", "b.com");
    expect(seen().init.method).toBe("POST");
    expect(JSON.parse(seen().init.body!)).toEqual({ domain: "b.com" });
    expect(cert.active).toBe(true);
  });
});
