/**
 * Integración: el ManagementDriver `db:web` persiste sitios/bases en
 * `resource_items` (fiable entre isolates). Solo corre con DATABASE_URL (CI).
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { eq } from "drizzle-orm";
import { createPostgresDb } from "./client";
import { resourceItems } from "./schema";
import { dbWebManagement } from "./resource-items";

const url = process.env["DATABASE_URL"];
const ctx = { agentUrl: "", agentToken: "" };

describe.skipIf(!url)("dbWebManagement (resource_items, integración Postgres)", () => {
  const db = createPostgresDb(url as string);
  const mgr = dbWebManagement(db);
  const REF = "test-acct";

  // Limpieza acotada a este REF (los tests de integración comparten la BD en CI).
  beforeAll(async () => {
    await db.delete(resourceItems).where(eq(resourceItems.resourceRef, REF));
  });
  afterAll(async () => {
    await (db as unknown as { $client: { end: () => Promise<void> } }).$client.end();
  });

  it("sitios: crear, listar y borrar (persistente)", async () => {
    expect(await mgr.sites!.listSites(ctx, REF)).toEqual([]);
    await mgr.sites!.createSite(ctx, REF, { domain: "uno.com" });
    await mgr.sites!.createSite(ctx, REF, { domain: "dos.com" });
    const sites = await mgr.sites!.listSites(ctx, REF);
    expect(sites.map((s) => s.domain).sort()).toEqual(["dos.com", "uno.com"]);
    await mgr.sites!.deleteSite(ctx, REF, "uno.com");
    expect((await mgr.sites!.listSites(ctx, REF)).map((s) => s.domain)).toEqual(["dos.com"]);
  });

  it("bases: crear, listar y borrar; aisladas por cuenta", async () => {
    await mgr.databases!.createDatabase(ctx, REF, { name: "wp", user: "wp_u", password: "x" });
    expect(await mgr.databases!.listDatabases(ctx, REF)).toEqual([{ name: "wp", user: "wp_u" }]);
    expect(await mgr.databases!.listDatabases(ctx, "otra-cuenta")).toEqual([]); // aislamiento
    await mgr.databases!.deleteDatabase(ctx, REF, "wp");
    expect(await mgr.databases!.listDatabases(ctx, REF)).toEqual([]);
  });

  it("ftp: crear, listar y borrar (homedir por defecto)", async () => {
    await mgr.files!.createFtpAccount(ctx, REF, { username: "ftp1", password: "x" });
    expect(await mgr.files!.listFtpAccounts(ctx, REF)).toEqual([{ username: "ftp1", homedir: "/" }]);
    await mgr.files!.deleteFtpAccount(ctx, REF, "ftp1");
    expect(await mgr.files!.listFtpAccounts(ctx, REF)).toEqual([]);
  });

  it("dns: crear (TTL por defecto), listar y borrar por id", async () => {
    const rec = await mgr.dns!.createRecord(ctx, REF, { type: "A", name: "@", value: "1.2.3.4" });
    expect(rec.ttl).toBe(3600);
    const recs = await mgr.dns!.listRecords(ctx, REF);
    expect(recs).toHaveLength(1);
    expect(recs[0]!.value).toBe("1.2.3.4");
    await mgr.dns!.deleteRecord(ctx, REF, rec.id);
    expect(await mgr.dns!.listRecords(ctx, REF)).toEqual([]);
  });

  it("ssl: emitir y listar certificados", async () => {
    await mgr.ssl!.issueCertificate(ctx, REF, "uno.com");
    const certs = await mgr.ssl!.listCertificates(ctx, REF);
    expect(certs.map((c) => c.domain)).toEqual(["uno.com"]);
    expect(certs[0]!.active).toBe(true);
  });

  it("apps: instalar, listar y desinstalar", async () => {
    const a = await mgr.apps!.install(ctx, REF, { app: "wordpress", domain: "uno.com" });
    expect(a.version).toBe("latest");
    const list = await mgr.apps!.listInstalled(ctx, REF);
    expect(list.map((x) => x.app)).toEqual(["wordpress"]);
    await mgr.apps!.uninstall(ctx, REF, a.id);
    expect(await mgr.apps!.listInstalled(ctx, REF)).toEqual([]);
  });
});
