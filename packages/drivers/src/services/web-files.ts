/**
 * Capacidad `FileOps` del driver `agent:web`: gestor de archivos (deep-link a la
 * herramienta externa del Nodo) + cuentas FTP, contra el agente (docs/08 slice 3).
 */
import type { FileOps, FtpAccount } from "@paneli/core";
import { agentRequest, type FetchFn } from "../agent/client";

const ftpBase = (ref: string) => `/clients/${encodeURIComponent(ref)}/ftp`;

export function agentWebFileOps(fetchFn?: FetchFn): FileOps {
  return {
    fileManagerUrl: (ctx, ref) => `${ctx.agentUrl}/clients/${encodeURIComponent(ref)}/files`,
    listFtpAccounts: (ctx, ref) => agentRequest<FtpAccount[]>(ctx, ftpBase(ref), "GET", undefined, fetchFn),
    createFtpAccount: (ctx, ref, input) => agentRequest<FtpAccount>(ctx, ftpBase(ref), "POST", input, fetchFn),
    async deleteFtpAccount(ctx, ref, username) {
      await agentRequest(ctx, `${ftpBase(ref)}/${encodeURIComponent(username)}`, "DELETE", undefined, fetchFn);
    },
  };
}
