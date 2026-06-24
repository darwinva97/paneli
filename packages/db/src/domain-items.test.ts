/**
 * Integración: el DomainManager `db:domain` persiste contactos y registros DNS en
 * `resource_items`. Solo corre con DATABASE_URL (CI). Limpieza acotada a su REF.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { eq } from "drizzle-orm";
import { createPostgresDb } from "./client";
import { resourceItems } from "./schema";
import { dbDomainManagement } from "./domain-items";

const url = process.env["DATABASE_URL"];
const ctx = { agentUrl: "", agentToken: "" };

describe.skipIf(!url)("dbDomainManagement (resource_items, integración Postgres)", () => {
  const db = createPostgresDb(url as string);
  const mgr = dbDomainManagement(db);
  const REF = "dom-test.com";

  beforeAll(async () => {
    await db.delete(resourceItems).where(eq(resourceItems.resourceRef, REF));
  });
  afterAll(async () => {
    await (db as unknown as { $client: { end: () => Promise<void> } }).$client.end();
  });

  it("contactos: crear (teléfono por defecto vacío), listar y borrar", async () => {
    await mgr.contacts!.create(ctx, REF, { name: "Juan", email: "j@x.com" });
    expect(await mgr.contacts!.list(ctx, REF)).toEqual([{ name: "Juan", email: "j@x.com", phone: "" }]);
    await mgr.contacts!.delete(ctx, REF, "Juan");
    expect(await mgr.contacts!.list(ctx, REF)).toEqual([]);
  });

  it("dns reutiliza el editor de zona (resource_items kind=dns)", async () => {
    const rec = await mgr.dns!.createRecord(ctx, REF, { type: "A", name: "@", value: "1.2.3.4" });
    expect((await mgr.dns!.listRecords(ctx, REF)).map((r) => r.value)).toEqual(["1.2.3.4"]);
    await mgr.dns!.deleteRecord(ctx, REF, rec.id);
    expect(await mgr.dns!.listRecords(ctx, REF)).toEqual([]);
  });
});
