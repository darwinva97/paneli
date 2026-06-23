import { describe, it, expect } from "vitest";
import { agentWebDnsOps } from "./web-dns";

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

describe("agent:web DnsOps", () => {
  it("listRecords → GET al endpoint dns", async () => {
    const { fetchFn, seen } = fakeFetch([{ id: "1", type: "A", name: "@", value: "1.2.3.4", ttl: 3600, priority: 0 }]);
    const recs = await agentWebDnsOps(fetchFn).listRecords(ctx, "acct1");
    expect(seen().url).toBe("https://node.test/clients/acct1/dns");
    expect(recs[0]?.type).toBe("A");
  });

  it("createRecord → POST con el registro", async () => {
    const { fetchFn, seen } = fakeFetch({ id: "2", type: "CNAME", name: "www", value: "acct1", ttl: 3600, priority: 0 });
    const rec = await agentWebDnsOps(fetchFn).createRecord(ctx, "acct1", { type: "CNAME", name: "www", value: "acct1" });
    expect(seen().init.method).toBe("POST");
    expect(JSON.parse(seen().init.body!)).toMatchObject({ type: "CNAME", name: "www", value: "acct1" });
    expect(rec.id).toBe("2");
  });

  it("deleteRecord → DELETE por id", async () => {
    const { fetchFn, seen } = fakeFetch({ ok: true });
    await agentWebDnsOps(fetchFn).deleteRecord(ctx, "acct1", "rec-9");
    expect(seen().url).toBe("https://node.test/clients/acct1/dns/rec-9");
    expect(seen().init.method).toBe("DELETE");
  });
});
