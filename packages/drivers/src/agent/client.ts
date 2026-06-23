/**
 * Cliente HTTP del agente Go (reusado de Bezenti). Base de todos los drivers
 * `agent:*`. `fetchFn` inyectable para testear sin un agente real.
 */
import type { AgentContext } from "@paneli/core";

export type FetchFn = typeof fetch;

export async function agentRequest<T = unknown>(
  ctx: AgentContext,
  path: string,
  method: string,
  body?: unknown,
  fetchFn: FetchFn = fetch,
): Promise<T> {
  const url = `${ctx.agentUrl}${path}`;
  const headers = { "X-Agent-Token": ctx.agentToken, "Content-Type": "application/json" };
  const res = await (body === undefined
    ? fetchFn(url, { method, headers })
    : fetchFn(url, { method, headers, body: JSON.stringify(body) }));
  if (!res.ok) {
    throw new Error(`agente ${method} ${path} → ${res.status}`);
  }
  return (await res.json()) as T;
}
