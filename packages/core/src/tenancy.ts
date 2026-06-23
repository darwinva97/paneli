/**
 * Árbol de tenants y reglas de scoping (docs/04).
 *
 * `canAccess` es LA regla transversal de multi-tenancy: un tenant solo puede ver
 * /tocar su propio subárbol. `subtree` alimenta el scoping de queries y el roll-up
 * de métricas (owner ve directos + indirectos; reseller solo los suyos).
 *
 * Lógica pura: se construye con la lista de tenants ya leída de la DB.
 */

export interface TenantNode {
  id: string;
  parentId: string | null;
}

export class TenantTree {
  private readonly parent = new Map<string, string | null>();
  private readonly children = new Map<string, string[]>();

  constructor(nodes: TenantNode[]) {
    for (const n of nodes) {
      this.parent.set(n.id, n.parentId);
      if (!this.children.has(n.id)) this.children.set(n.id, []);
      if (n.parentId) {
        const arr = this.children.get(n.parentId) ?? [];
        arr.push(n.id);
        this.children.set(n.parentId, arr);
      }
    }
  }

  isRoot(id: string): boolean {
    return (this.parent.get(id) ?? null) === null;
  }

  /** Self + todos los descendientes (con guarda anti-ciclo). */
  subtree(id: string): string[] {
    const out: string[] = [];
    const seen = new Set<string>();
    const stack: string[] = [id];
    while (stack.length > 0) {
      const cur = stack.pop();
      if (cur === undefined || seen.has(cur)) continue;
      seen.add(cur);
      out.push(cur);
      for (const c of this.children.get(cur) ?? []) stack.push(c);
    }
    return out;
  }

  descendants(id: string): string[] {
    return this.subtree(id).filter((x) => x !== id);
  }

  /** Cadena hacia la raíz (más cercano primero), sin incluirse a sí mismo. */
  ancestors(id: string): string[] {
    const out: string[] = [];
    const seen = new Set<string>([id]);
    let p = this.parent.get(id) ?? null;
    while (p !== null && !seen.has(p)) {
      out.push(p);
      seen.add(p);
      p = this.parent.get(p) ?? null;
    }
    return out;
  }

  /** Regla de scoping: actor accede a target si target está en su subárbol. */
  canAccess(actor: string, target: string): boolean {
    if (actor === target) return true;
    return this.subtree(actor).includes(target);
  }
}
