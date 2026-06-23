/**
 * Capacidad `DatabaseOps` del driver `agent:web`: bases de datos MySQL/MariaDB de
 * la cuenta, contra el agente del Nodo (docs/08 slice 2). phpMyAdmin = deep-link
 * a la herramienta externa (regla 8 del doc de referencia).
 */
import type { DatabaseOps, Database } from "@paneli/core";
import { agentRequest, type FetchFn } from "../agent/client";

const base = (ref: string) => `/clients/${encodeURIComponent(ref)}/databases`;

export function agentWebDatabaseOps(fetchFn?: FetchFn): DatabaseOps {
  return {
    listDatabases: (ctx, ref) => agentRequest<Database[]>(ctx, base(ref), "GET", undefined, fetchFn),
    createDatabase: (ctx, ref, input) => agentRequest<Database>(ctx, base(ref), "POST", input, fetchFn),
    async deleteDatabase(ctx, ref, name) {
      await agentRequest(ctx, `${base(ref)}/${encodeURIComponent(name)}`, "DELETE", undefined, fetchFn);
    },
    phpMyAdminUrl: (ctx, ref) => `${ctx.agentUrl}/clients/${encodeURIComponent(ref)}/phpmyadmin`,
  };
}
