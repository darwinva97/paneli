import { describe, it, expect } from "vitest";
import { emailCapabilities } from "@paneli/core";
import { agentMailboxOps, agentForwarderOps, agentEmailManagement } from "./email-management";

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

describe("agent:email", () => {
  it("mailboxes.create → POST con dirección y clave", async () => {
    const { fetchFn, seen } = fakeFetch({ address: "a@d.com", quotaMb: 1024 });
    const mb = await agentMailboxOps(fetchFn).create(ctx, "mail1", { address: "a@d.com", password: "x", quotaMb: 1024 });
    expect(seen().url).toBe("https://node.test/clients/mail1/mailboxes");
    expect(seen().init.method).toBe("POST");
    expect(JSON.parse(seen().init.body!)).toMatchObject({ address: "a@d.com" });
    expect(mb.address).toBe("a@d.com");
  });

  it("forwarders.delete → DELETE por origen", async () => {
    const { fetchFn, seen } = fakeFetch({ ok: true });
    await agentForwarderOps(fetchFn).delete(ctx, "mail1", "ventas@d.com");
    expect(seen().url).toBe("https://node.test/clients/mail1/forwarders/ventas%40d.com");
    expect(seen().init.method).toBe("DELETE");
  });

  it("agentEmailManagement expone buzones, reenviadores y alias", () => {
    expect(emailCapabilities(agentEmailManagement())).toEqual(["mailboxes", "forwarders", "aliases"]);
  });
});
