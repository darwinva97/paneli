import { describe, it, expect } from "vitest";
import { agentWebFileOps } from "./web-files";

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

describe("agent:web FileOps", () => {
  it("fileManagerUrl es un deep-link al gestor externo del nodo", () => {
    expect(agentWebFileOps().fileManagerUrl(ctx, "acct1")).toBe("https://node.test/clients/acct1/files");
  });

  it("listFtpAccounts → GET al endpoint ftp", async () => {
    const { fetchFn, seen } = fakeFetch([{ username: "u1" }]);
    const ftp = await agentWebFileOps(fetchFn).listFtpAccounts(ctx, "acct1");
    expect(seen().url).toBe("https://node.test/clients/acct1/ftp");
    expect(seen().init.method).toBe("GET");
    expect(ftp).toEqual([{ username: "u1" }]);
  });

  it("createFtpAccount → POST con usuario/clave", async () => {
    const { fetchFn, seen } = fakeFetch({ username: "u2", homedir: "/public_html" });
    const a = await agentWebFileOps(fetchFn).createFtpAccount(ctx, "acct1", {
      username: "u2",
      password: "secreta",
      homedir: "/public_html",
    });
    expect(seen().init.method).toBe("POST");
    expect(JSON.parse(seen().init.body!)).toEqual({ username: "u2", password: "secreta", homedir: "/public_html" });
    expect(a.username).toBe("u2");
  });

  it("deleteFtpAccount → DELETE por usuario", async () => {
    const { fetchFn, seen } = fakeFetch({ ok: true });
    await agentWebFileOps(fetchFn).deleteFtpAccount(ctx, "acct1", "u2");
    expect(seen().url).toBe("https://node.test/clients/acct1/ftp/u2");
    expect(seen().init.method).toBe("DELETE");
  });
});
