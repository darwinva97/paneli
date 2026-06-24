/**
 * EmailManager `db:email`: respalda buzones/reenviadores/alias en `resource_items`
 * (persistencia en la BD, fiable entre isolates, sin Nodo real). El path real es
 * `agent:email`. Mismo enfoque que `db:web` (docs/08, DP-E).
 */
import { and, eq } from "drizzle-orm";
import type {
  EmailManager, MailboxOps, ForwarderOps, AliasOps, Mailbox, Forwarder, EmailAlias,
} from "@paneli/core";
import type { Db } from "./client";
import { resourceItems } from "./schema";

function mailboxOps(db: Db): MailboxOps {
  return {
    async list(_ctx, ref) {
      const rows = await db
        .select()
        .from(resourceItems)
        .where(and(eq(resourceItems.resourceRef, ref), eq(resourceItems.kind, "mailbox")));
      return rows.map((r) => {
        const d = (r.data ?? {}) as { quotaMb?: number };
        return { address: r.name, quotaMb: d.quotaMb ?? 1024 } satisfies Mailbox;
      });
    },
    async create(_ctx, ref, i) {
      const quotaMb = i.quotaMb ?? 1024;
      await db
        .insert(resourceItems)
        .values({ resourceRef: ref, kind: "mailbox", name: i.address, data: { quotaMb } })
        .onConflictDoNothing();
      return { address: i.address, quotaMb };
    },
    async delete(_ctx, ref, address) {
      await db
        .delete(resourceItems)
        .where(and(eq(resourceItems.resourceRef, ref), eq(resourceItems.kind, "mailbox"), eq(resourceItems.name, address)));
    },
  };
}

function forwarderOps(db: Db): ForwarderOps {
  return {
    async list(_ctx, ref) {
      const rows = await db
        .select()
        .from(resourceItems)
        .where(and(eq(resourceItems.resourceRef, ref), eq(resourceItems.kind, "forwarder")));
      return rows.map((r) => {
        const d = (r.data ?? {}) as { to?: string };
        return { from: r.name, to: d.to ?? "" } satisfies Forwarder;
      });
    },
    async create(_ctx, ref, i) {
      await db
        .insert(resourceItems)
        .values({ resourceRef: ref, kind: "forwarder", name: i.from, data: { to: i.to } })
        .onConflictDoNothing();
      return { from: i.from, to: i.to };
    },
    async delete(_ctx, ref, from) {
      await db
        .delete(resourceItems)
        .where(and(eq(resourceItems.resourceRef, ref), eq(resourceItems.kind, "forwarder"), eq(resourceItems.name, from)));
    },
  };
}

function aliasOps(db: Db): AliasOps {
  return {
    async list(_ctx, ref) {
      const rows = await db
        .select()
        .from(resourceItems)
        .where(and(eq(resourceItems.resourceRef, ref), eq(resourceItems.kind, "alias")));
      return rows.map((r) => {
        const d = (r.data ?? {}) as { target?: string };
        return { alias: r.name, target: d.target ?? "" } satisfies EmailAlias;
      });
    },
    async create(_ctx, ref, i) {
      await db
        .insert(resourceItems)
        .values({ resourceRef: ref, kind: "alias", name: i.alias, data: { target: i.target } })
        .onConflictDoNothing();
      return { alias: i.alias, target: i.target };
    },
    async delete(_ctx, ref, alias) {
      await db
        .delete(resourceItems)
        .where(and(eq(resourceItems.resourceRef, ref), eq(resourceItems.kind, "alias"), eq(resourceItems.name, alias)));
    },
  };
}

export function dbEmailManagement(db: Db): EmailManager {
  return {
    id: "db:email",
    serviceType: "email",
    mailboxes: mailboxOps(db),
    forwarders: forwarderOps(db),
    aliases: aliasOps(db),
  };
}
