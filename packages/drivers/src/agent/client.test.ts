import { describe, it, expect, vi } from "vitest";
import { agentRequest } from "./client";

const ctx = { agentUrl: "https://node.example", agentToken: "tok" };

describe("agentRequest", () => {
  it("construye la petición con token + JSON y parsea la respuesta", async () => {
    const fetchFn = vi.fn(async () => new Response(JSON.stringify({ ok: true, db: "x" }), { status: 200 }));
    const r = await agentRequest(ctx, "/clients", "POST", { id: "c1" }, fetchFn);
    expect(fetchFn).toHaveBeenCalledWith("https://node.example/clients", {
      method: "POST",
      headers: { "X-Agent-Token": "tok", "Content-Type": "application/json" },
      body: JSON.stringify({ id: "c1" }),
    });
    expect(r).toEqual({ ok: true, db: "x" });
  });

  it("sin body no envía body", async () => {
    const fetchFn = vi.fn(async () => new Response("{}", { status: 200 }));
    await agentRequest(ctx, "/health", "GET", undefined, fetchFn);
    expect(fetchFn.mock.calls[0]?.[1]?.body).toBeUndefined();
  });

  it("lanza si el agente responde !ok", async () => {
    const fetchFn = vi.fn(async () => new Response("nope", { status: 502 }));
    await expect(agentRequest(ctx, "/x", "GET", undefined, fetchFn)).rejects.toThrow(/502/);
  });
});
