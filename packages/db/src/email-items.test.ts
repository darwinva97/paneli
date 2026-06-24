/**
 * Integración: el EmailManager `db:email` persiste buzones/reenviadores/alias en
 * `resource_items`. Solo corre con DATABASE_URL (CI). Limpieza acotada a su REF.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { eq } from "drizzle-orm";
import { createPostgresDb } from "./client";
import { resourceItems } from "./schema";
import { dbEmailManagement } from "./email-items";

const url = process.env["DATABASE_URL"];
const ctx = { agentUrl: "", agentToken: "" };

describe.skipIf(!url)("dbEmailManagement (resource_items, integración Postgres)", () => {
  const db = createPostgresDb(url as string);
  const mgr = dbEmailManagement(db);
  const REF = "mail-test";

  beforeAll(async () => {
    await db.delete(resourceItems).where(eq(resourceItems.resourceRef, REF));
  });
  afterAll(async () => {
    await (db as unknown as { $client: { end: () => Promise<void> } }).$client.end();
  });

  it("buzones: crear (cuota por defecto), listar y borrar", async () => {
    await mgr.mailboxes!.create(ctx, REF, { address: "a@d.com", password: "x" });
    expect(await mgr.mailboxes!.list(ctx, REF)).toEqual([{ address: "a@d.com", quotaMb: 1024 }]);
    await mgr.mailboxes!.delete(ctx, REF, "a@d.com");
    expect(await mgr.mailboxes!.list(ctx, REF)).toEqual([]);
  });

  it("reenviadores y alias persisten, aislados por servicio", async () => {
    await mgr.forwarders!.create(ctx, REF, { from: "v@d.com", to: "g@gmail.com" });
    await mgr.aliases!.create(ctx, REF, { alias: "i@d.com", target: "a@d.com" });
    expect(await mgr.forwarders!.list(ctx, REF)).toEqual([{ from: "v@d.com", to: "g@gmail.com" }]);
    expect(await mgr.aliases!.list(ctx, REF)).toEqual([{ alias: "i@d.com", target: "a@d.com" }]);
    expect(await mgr.forwarders!.list(ctx, "otro-servicio")).toEqual([]); // aislamiento
  });
});
