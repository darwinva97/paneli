/**
 * Integración: el ObjectStorageManager `db:object-storage` persiste los buckets
 * (metadatos) en `resource_items` (kind `bucket`). Solo corre con DATABASE_URL
 * (CI). Limpieza por REF.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { eq } from "drizzle-orm";
import { createPostgresDb } from "./client";
import { resourceItems } from "./schema";
import { dbObjectStorage } from "./storage-items";

const url = process.env["DATABASE_URL"];
const ctx = { agentUrl: "", agentToken: "" };

describe.skipIf(!url)("dbObjectStorage (resource_items, integración Postgres)", () => {
  const db = createPostgresDb(url as string);
  const mgr = dbObjectStorage(db);
  const REF = "storage-test";

  beforeAll(async () => {
    await db.delete(resourceItems).where(eq(resourceItems.resourceRef, REF));
  });
  afterAll(async () => {
    await (db as unknown as { $client: { end: () => Promise<void> } }).$client.end();
  });

  it("info devuelve datos de conexión S3", async () => {
    const info = await mgr.storage!.info(ctx, REF);
    expect(info.endpoint).toContain("s3.");
    expect(info.region).toBeTruthy();
  });

  it("createBucket persiste con acceso private por defecto y se lista", async () => {
    const b = await mgr.storage!.createBucket(ctx, REF, { name: "mis-archivos" });
    expect(b.access).toBe("private");
    expect(b.sizeBytes).toBe(0);
    const list = await mgr.storage!.listBuckets(ctx, REF);
    expect(list.map((x) => x.name)).toContain("mis-archivos");
  });

  it("setBucketAccess alterna público/privado y persiste", async () => {
    await mgr.storage!.createBucket(ctx, REF, { name: "publico", access: "private" });
    const up = await mgr.storage!.setBucketAccess(ctx, REF, "publico", "public");
    expect(up.access).toBe("public");
    const again = (await mgr.storage!.listBuckets(ctx, REF)).find((x) => x.name === "publico");
    expect(again!.access).toBe("public"); // persistió
  });

  it("deleteBucket elimina", async () => {
    await mgr.storage!.createBucket(ctx, REF, { name: "temporal" });
    await mgr.storage!.deleteBucket(ctx, REF, "temporal");
    expect((await mgr.storage!.listBuckets(ctx, REF)).map((x) => x.name)).not.toContain("temporal");
  });
});
