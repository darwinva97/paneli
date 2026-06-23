/**
 * Repositorios con scoping. La capa de app pasa los tenantIds del subárbol
 * (TenantTree.subtree) y el repo acota la query. El control plane consume esto
 * como su puerto `Repo` (compatibilidad estructural, sin acoplar db→control-plane).
 */
import { inArray } from "drizzle-orm";
import type { Db } from "./client";
import { subscriptions, tenants } from "./schema";

/** Todos los tenants (id+parentId) para construir el TenantTree (scoping). */
export async function listTenants(db: Db): Promise<{ id: string; parentId: string | null }[]> {
  return db.select({ id: tenants.id, parentId: tenants.parentId }).from(tenants);
}

export function subscriptionsRepo(db: Db) {
  return {
    async listSubscriptions(tenantIds: string[]): Promise<{ id: string; tenantId: string }[]> {
      if (tenantIds.length === 0) return [];
      const rows = await db
        .select({ id: subscriptions.id, tenantId: subscriptions.tenantId })
        .from(subscriptions)
        .where(inArray(subscriptions.tenantId, tenantIds));
      return rows;
    },
  };
}
