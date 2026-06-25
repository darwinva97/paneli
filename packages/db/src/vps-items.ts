/**
 * VpsManager `db:vps`: estado de la instancia (specs, energía, OS) en una fila de
 * `resource_items` (kind `vps`, name `self`). Simulación sin hypervisor real; el
 * aprovisionamiento real requiere un ComputeProvider. docs/11.
 */
import { and, eq } from "drizzle-orm";
import type { VpsManager, VpsOps, VpsInstance, VpsBackup, FirewallRule, SshKey } from "@paneli/core";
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
    async listBackups(_ctx, ref) {
      const rows = await db
        .select()
        .from(resourceItems)
        .where(and(eq(resourceItems.resourceRef, ref), eq(resourceItems.kind, "vps-backup")));
      return rows.map((r) => {
        const d = (r.data ?? {}) as { note?: string };
        const createdAt = r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt ?? "");
        return { id: r.name, createdAt, note: d.note ?? "" } satisfies VpsBackup;
      });
    },
    async createBackup(_ctx, ref, note) {
      const id = crypto.randomUUID();
      await db.insert(resourceItems).values({ resourceRef: ref, kind: "vps-backup", name: id, data: { note } });
      return { id, createdAt: new Date().toISOString(), note };
    },
    async listFirewall(_ctx, ref) {
      const rows = await db
        .select()
        .from(resourceItems)
        .where(and(eq(resourceItems.resourceRef, ref), eq(resourceItems.kind, "vps-fw")));
      return rows.map((r) => {
        const d = (r.data ?? {}) as Partial<FirewallRule>;
        return { id: r.name, port: d.port ?? "", action: d.action ?? "allow", source: d.source ?? "any" } satisfies FirewallRule;
      });
    },
    async addFirewallRule(_ctx, ref, input) {
      const id = crypto.randomUUID();
      const rule: FirewallRule = { id, port: input.port, action: input.action, source: input.source ?? "any" };
      await db
        .insert(resourceItems)
        .values({ resourceRef: ref, kind: "vps-fw", name: id, data: { port: rule.port, action: rule.action, source: rule.source } });
      return rule;
    },
    async deleteFirewallRule(_ctx, ref, id) {
      await db
        .delete(resourceItems)
        .where(and(eq(resourceItems.resourceRef, ref), eq(resourceItems.kind, "vps-fw"), eq(resourceItems.name, id)));
    },
    async listSshKeys(_ctx, ref) {
      const rows = await db
        .select()
        .from(resourceItems)
        .where(and(eq(resourceItems.resourceRef, ref), eq(resourceItems.kind, "ssh-key")));
      return rows.map((r) => {
        const d = (r.data ?? {}) as { name?: string; publicKey?: string };
        return { id: r.name, name: d.name ?? "", publicKey: d.publicKey ?? "" } satisfies SshKey;
      });
    },
    async addSshKey(_ctx, ref, input) {
      const id = crypto.randomUUID();
      await db
        .insert(resourceItems)
        .values({ resourceRef: ref, kind: "ssh-key", name: id, data: { name: input.name, publicKey: input.publicKey } });
      return { id, name: input.name, publicKey: input.publicKey };
    },
    async deleteSshKey(_ctx, ref, id) {
      await db
        .delete(resourceItems)
        .where(and(eq(resourceItems.resourceRef, ref), eq(resourceItems.kind, "ssh-key"), eq(resourceItems.name, id)));
    },
  };
}

export function dbVpsManagement(db: Db): VpsManager {
  return { id: "db:vps", serviceType: "vps", vps: vpsOps(db) };
}
