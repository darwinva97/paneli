/**
 * DomainManager `db:domain`: editor de zona DNS (reutiliza `dbDnsOps`) + perfiles
 * de contacto, persistidos en `resource_items` (kind `dns`/`contact`, clave =
 * nombre del dominio). El registro/transferencia real necesita un registrador.
 */
import { and, eq } from "drizzle-orm";
import type { DomainManager, ContactOps, ContactProfile } from "@paneli/core";
import type { Db } from "./client";
import { resourceItems } from "./schema";
import { dbDnsOps } from "./resource-items";

function contactOps(db: Db): ContactOps {
  return {
    async list(_ctx, ref) {
      const rows = await db
        .select()
        .from(resourceItems)
        .where(and(eq(resourceItems.resourceRef, ref), eq(resourceItems.kind, "contact")));
      return rows.map((r) => {
        const d = (r.data ?? {}) as { email?: string; phone?: string };
        return { name: r.name, email: d.email ?? "", phone: d.phone ?? "" } satisfies ContactProfile;
      });
    },
    async create(_ctx, ref, i) {
      const phone = i.phone ?? "";
      await db
        .insert(resourceItems)
        .values({ resourceRef: ref, kind: "contact", name: i.name, data: { email: i.email, phone } })
        .onConflictDoNothing();
      return { name: i.name, email: i.email, phone };
    },
    async delete(_ctx, ref, name) {
      await db
        .delete(resourceItems)
        .where(and(eq(resourceItems.resourceRef, ref), eq(resourceItems.kind, "contact"), eq(resourceItems.name, name)));
    },
  };
}

export function dbDomainManagement(db: Db): DomainManager {
  return { id: "db:domain", serviceType: "domain", dns: dbDnsOps(db), contacts: contactOps(db) };
}
