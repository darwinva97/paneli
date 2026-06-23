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
  const res = await fetchFn(`${ctx.agentUrl}${path}`, {
    method,
    headers: { "X-Agent-Token": ctx.agentToken, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error(`agente ${method} ${path} → ${res.status}`);
  }
  return (await res.json()) as T;
}
