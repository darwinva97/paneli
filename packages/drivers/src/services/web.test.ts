import { describe, it, expect, vi } from "vitest";
import { agentWebDriver } from "./web";

const ctx = { agentUrl: "https://node.example", agentToken: "tok" };

describe("agentWebDriver", () => {
  it("provision llama POST /clients y devuelve externalRef + connection", async () => {
    const fetchFn = vi.fn(async () => new Response(JSON.stringify({ db_name: "cli_x_db", db_user: "u" }), { status: 200 }));
    const drv = agentWebDriver(fetchFn);
    const res = await drv.provision(ctx, { id: "c1", linux_user: "cli_x" });

    const call = fetchFn.mock.calls[0];
    expect(call?.[0]).toBe("https://node.example/clients");
    expect(call?.[1]?.method).toBe("POST");
    expect(res.externalRef).toBe("c1");
    expect(res.connection).toMatchObject({ db_name: "cli_x_db" });
  });

  it("deprovision llama DELETE /clients/:ref", async () => {
    const fetchFn = vi.fn(async () => new Response("{}", { status: 200 }));
    await agentWebDriver(fetchFn).deprovision(ctx, "cli_x");
    expect(fetchFn.mock.calls[0]?.[0]).toBe("https://node.example/clients/cli_x");
    expect(fetchFn.mock.calls[0]?.[1]?.method).toBe("DELETE");
  });

  it("id y serviceType correctos", () => {
    const drv = agentWebDriver();
    expect(drv.id).toBe("agent:web");
    expect(drv.serviceType).toBe("web");
  });
});
