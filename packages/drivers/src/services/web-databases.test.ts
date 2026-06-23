import { describe, it, expect } from "vitest";
import { agentWebDatabaseOps } from "./web-databases";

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

describe("agent:web DatabaseOps", () => {
  it("listDatabases → GET al endpoint del agente", async () => {
    const { fetchFn, seen } = fakeFetch([{ name: "wp", user: "wp" }]);
    const dbs = await agentWebDatabaseOps(fetchFn).listDatabases(ctx, "acct1");
    expect(seen().url).toBe("https://node.test/clients/acct1/databases");
    expect(seen().init.method).toBe("GET");
    expect(dbs).toEqual([{ name: "wp", user: "wp" }]);
  });

  it("createDatabase → POST con nombre/usuario/clave", async () => {
    const { fetchFn, seen } = fakeFetch({ name: "tienda", user: "t" });
    const db = await agentWebDatabaseOps(fetchFn).createDatabase(ctx, "acct1", {
      name: "tienda",
      user: "t",
      password: "secreta",
    });
    expect(seen().init.method).toBe("POST");
    expect(JSON.parse(seen().init.body!)).toEqual({ name: "tienda", user: "t", password: "secreta" });
    expect(db.name).toBe("tienda");
  });

  it("deleteDatabase → DELETE por nombre", async () => {
    const { fetchFn, seen } = fakeFetch({ ok: true });
    await agentWebDatabaseOps(fetchFn).deleteDatabase(ctx, "acct1", "tienda");
    expect(seen().url).toBe("https://node.test/clients/acct1/databases/tienda");
    expect(seen().init.method).toBe("DELETE");
  });

  it("phpMyAdminUrl es un deep-link a la herramienta externa del nodo", () => {
    const url = agentWebDatabaseOps().phpMyAdminUrl(ctx, "acct1");
    expect(url).toBe("https://node.test/clients/acct1/phpmyadmin");
  });
});
