/**
 * Capa de scoping del control plane (docs/04). Envuelve TenantTree con la
 * semántica HTTP: un actor solo puede tocar su subárbol.
 */
import { TenantTree } from "@paneli/core";

export class ForbiddenError extends Error {
  constructor(message = "forbidden") {
    super(message);
    this.name = "ForbiddenError";
  }
}

/** Ids de tenant a los que se debe acotar una query (subárbol del actor/target). */
export function scopeTenantIds(tree: TenantTree, tenantId: string): string[] {
  return tree.subtree(tenantId);
}

/** Lanza ForbiddenError si el actor no puede acceder al tenant objetivo. */
export function assertAccess(tree: TenantTree, actorTenantId: string, targetTenantId: string): void {
  if (!tree.canAccess(actorTenantId, targetTenantId)) {
    throw new ForbiddenError(`tenant ${actorTenantId} no puede acceder a ${targetTenantId}`);
  }
}
