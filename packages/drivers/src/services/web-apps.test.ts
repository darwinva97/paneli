import { describe, it, expect } from "vitest";
import { agentWebAppOps } from "./web-apps";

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

describe("agent:web AppOps", () => {
  it("listInstalled → GET al endpoint apps", async () => {
    const { fetchFn, seen } = fakeFetch([{ id: "a1", app: "wordpress", domain: "x.com", version: "6.5", adminUrl: "" }]);
    const apps = await agentWebAppOps(fetchFn).listInstalled(ctx, "acct1");
    expect(seen().url).toBe("https://node.test/clients/acct1/apps");
    expect(apps[0]?.app).toBe("wordpress");
  });

  it("install → POST con app + dominio", async () => {
    const { fetchFn, seen } = fakeFetch({ id: "a2", app: "woocommerce", domain: "t.com", version: "x", adminUrl: "" });
    const app = await agentWebAppOps(fetchFn).install(ctx, "acct1", { app: "woocommerce", domain: "t.com" });
    expect(seen().init.method).toBe("POST");
    expect(JSON.parse(seen().init.body!)).toEqual({ app: "woocommerce", domain: "t.com" });
    expect(app.id).toBe("a2");
  });

  it("uninstall → DELETE por id", async () => {
    const { fetchFn, seen } = fakeFetch({ ok: true });
    await agentWebAppOps(fetchFn).uninstall(ctx, "acct1", "a9");
    expect(seen().url).toBe("https://node.test/clients/acct1/apps/a9");
    expect(seen().init.method).toBe("DELETE");
  });
});
