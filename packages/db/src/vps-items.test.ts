/**
 * Integración: el VpsManager `db:vps` persiste el estado de la instancia (energía,
 * OS) en `resource_items`. Solo corre con DATABASE_URL (CI). Limpieza por REF.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { eq } from "drizzle-orm";
import { createPostgresDb } from "./client";
import { resourceItems } from "./schema";
import { dbVpsManagement } from "./vps-items";

const url = process.env["DATABASE_URL"];
const ctx = { agentUrl: "", agentToken: "" };

describe.skipIf(!url)("dbVpsManagement (resource_items, integración Postgres)", () => {
  const db = createPostgresDb(url as string);
  const mgr = dbVpsManagement(db);
  const REF = "vps-test";

  beforeAll(async () => {
    await db.delete(resourceItems).where(eq(resourceItems.resourceRef, REF));
  });
  afterAll(async () => {
    await (db as unknown as { $client: { end: () => Promise<void> } }).$client.end();
  });

  it("get devuelve la instancia por defecto (encendida) si no hay estado", async () => {
    const inst = await mgr.vps!.get(ctx, REF);
    expect(inst.power).toBe("running");
    expect(inst.os).toBe("ubuntu-22.04");
  });

  it("setPower apaga y persiste; reinstall cambia OS y reenciende", async () => {
    const off = await mgr.vps!.setPower(ctx, REF, "stop");
    expect(off.power).toBe("stopped");
    expect((await mgr.vps!.get(ctx, REF)).power).toBe("stopped"); // persistió

    const re = await mgr.vps!.reinstall(ctx, REF, "debian-12");
    expect(re.os).toBe("debian-12");
    expect(re.power).toBe("running");
    expect((await mgr.vps!.get(ctx, REF)).os).toBe("debian-12");
  });

  it("backups: crear y listar (persistente)", async () => {
    await mgr.vps!.createBackup(ctx, REF, "antes de actualizar");
    const bs = await mgr.vps!.listBackups(ctx, REF);
    expect(bs).toHaveLength(1);
    expect(bs[0]!.note).toBe("antes de actualizar");
  });

  it("firewall: añadir, listar y borrar reglas", async () => {
    const r = await mgr.vps!.addFirewallRule(ctx, REF, { port: "22", action: "allow" });
    expect((await mgr.vps!.listFirewall(ctx, REF)).map((x) => x.port)).toEqual(["22"]);
    expect((await mgr.vps!.listFirewall(ctx, REF))[0]!.source).toBe("any"); // default
    await mgr.vps!.deleteFirewallRule(ctx, REF, r.id);
    expect(await mgr.vps!.listFirewall(ctx, REF)).toEqual([]);
  });

  it("ssh keys: añadir, listar y borrar (acceso por clave)", async () => {
    const k = await mgr.vps!.addSshKey(ctx, REF, { name: "laptop", publicKey: "ssh-ed25519 AAAA usuario@host" });
    expect((await mgr.vps!.listSshKeys(ctx, REF)).map((x) => x.name)).toEqual(["laptop"]);
    await mgr.vps!.deleteSshKey(ctx, REF, k.id);
    expect(await mgr.vps!.listSshKeys(ctx, REF)).toEqual([]);
  });
});
