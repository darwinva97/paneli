/**
 * VpsManager `db:vps`: estado de la instancia (specs, energía, OS) en una fila de
 * `resource_items` (kind `vps`, name `self`). Simulación sin hypervisor real; el
 * aprovisionamiento real requiere un ComputeProvider. docs/11.
 */
import { and, eq } from "drizzle-orm";
import type { VpsManager, VpsOps, VpsInstance } from "@paneli/core";
import { defaultVpsInstance } from "@paneli/core";
import type { Db } from "./client";
import { resourceItems } from "./schema";

function vpsOps(db: Db): VpsOps {
  async function read(ref: string): Promise<VpsInstance> {
    const [r] = await db
      .select()
      .from(resourceItems)
      .where(and(eq(resourceItems.resourceRef, ref), eq(resourceItems.kind, "vps"), eq(resourceItems.name, "self")))
      .limit(1);
    // Merge con el default → robusto ante campos faltantes.
    return { ...defaultVpsInstance(ref), ...((r?.data ?? {}) as Partial<VpsInstance>) };
  }
  async function write(ref: string, inst: VpsInstance): Promise<void> {
    await db
      .insert(resourceItems)
      .values({ resourceRef: ref, kind: "vps", name: "self", data: inst })
      .onConflictDoUpdate({
        target: [resourceItems.resourceRef, resourceItems.kind, resourceItems.name],
        set: { data: inst },
      });
  }
  return {
    async get(_ctx, ref) {
      return read(ref);
    },
    async setPower(_ctx, ref, action) {
      const next: VpsInstance = { ...(await read(ref)), power: action === "stop" ? "stopped" : "running" };
      await write(ref, next);
      return next;
    },
    async reinstall(_ctx, ref, os) {
      const next: VpsInstance = { ...(await read(ref)), os, power: "running" };
      await write(ref, next);
      return next;
    },
  };
}

export function dbVpsManagement(db: Db): VpsManager {
  return { id: "db:vps", serviceType: "vps", vps: vpsOps(db) };
}
