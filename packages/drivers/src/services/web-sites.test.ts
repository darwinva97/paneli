import { describe, it, expect } from "vitest";
import { agentWebSiteOps, agentWebManagement } from "./web-sites";
import { managementCapabilities } from "@paneli/core";

const ctx = { agentUrl: "https://node.test", agentToken: "tok" };

type Seen = { url: string; init: { method?: string; headers?: Record<string, string>; body?: string } };
function fakeFetch(status: number, payload: unknown): { fetchFn: typeof fetch; seen: () => Seen } {
  let captured: Seen;
  const fetchFn = (async (url: string, init: Seen["init"]) => {
    captured = { url, init: init ?? {} };
    return new Response(JSON.stringify(payload), { status });
  }) as unknown as typeof fetch;
  return { fetchFn, seen: () => captured };
}

describe("agent:web SiteOps", () => {
  it("listSites → GET al endpoint del agente con X-Agent-Token", async () => {
    const { fetchFn, seen } = fakeFetch(200, [{ id: "s1", domain: "a.com" }]);
    const sites = await agentWebSiteOps(fetchFn).listSites(ctx, "acct1");
    expect(seen().url).toBe("https://node.test/clients/acct1/sites");
    expect(seen().init.method).toBe("GET");
    expect(seen().init.headers?.["X-Agent-Token"]).toBe("tok");
    expect(sites).toEqual([{ id: "s1", domain: "a.com" }]);
  });

  it("createSite → POST con el dominio en el body", async () => {
    const { fetchFn, seen } = fakeFetch(200, { id: "s2", domain: "b.com" });
    const site = await agentWebSiteOps(fetchFn).createSite(ctx, "acct1", { domain: "b.com" });
    expect(seen().url).toBe("https://node.test/clients/acct1/sites");
    expect(seen().init.method).toBe("POST");
    expect(JSON.parse(seen().init.body!)).toEqual({ domain: "b.com" });
    expect(site.domain).toBe("b.com");
  });

  it("deleteSite → DELETE al sitio concreto", async () => {
    const { fetchFn, seen } = fakeFetch(200, { ok: true });
    await agentWebSiteOps(fetchFn).deleteSite(ctx, "acct1", "s9");
    expect(seen().url).toBe("https://node.test/clients/acct1/sites/s9");
    expect(seen().init.method).toBe("DELETE");
  });

  it("agentWebManagement expone la capacidad sites", () => {
    expect(managementCapabilities(agentWebManagement())).toEqual(["sites"]);
  });
});
