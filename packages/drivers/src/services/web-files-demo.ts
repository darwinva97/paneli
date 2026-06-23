/**
 * `FileOps` in-memory para demo/dev (sin Nodo real; estado por isolate).
 * El path real es `agentWebFileOps`.
 */
import type { FileOps, FtpAccount } from "@paneli/core";

export function demoFileOps(seed?: Record<string, FtpAccount[]>): FileOps {
  const store = new Map<string, FtpAccount[]>(
    Object.entries(seed ?? {}).map(([k, v]) => [k, [...v]] as [string, FtpAccount[]]),
  );
  return {
    fileManagerUrl: () => "", // sin gestor externo en modo demo
    async listFtpAccounts(_ctx, ref) {
      return store.get(ref) ?? [];
    },
    async createFtpAccount(_ctx, ref, input) {
      const a: FtpAccount = { username: input.username, homedir: input.homedir ?? "/" };
      store.set(ref, [...(store.get(ref) ?? []), a]);
      return a;
    },
    async deleteFtpAccount(_ctx, ref, username) {
      store.set(ref, (store.get(ref) ?? []).filter((a) => a.username !== username));
    },
  };
}
