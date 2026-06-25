/**
 * ObjectStorageManager `db:object-storage`: metadatos de cada bucket en una fila de
 * `resource_items` (kind `bucket`, name = nombre del bucket). Ultra liviano: no
 * guarda objetos ni proxia bytes; el dato real vive en R2/S3/MinIO (driver real).
 * docs/15, D-013.
 */
import { and, eq } from "drizzle-orm";
import type { ObjectStorageManager, BucketOps, Bucket, BucketAccess } from "@paneli/core";
import { defaultStorageInfo, normalizeAccess } from "@paneli/core";
import type { Db } from "./client";
import { resourceItems } from "./schema";

type BucketData = { access?: BucketAccess; region?: string; sizeBytes?: number; objects?: number };

function bucketOps(db: Db): BucketOps {
  function toBucket(name: string, data: BucketData, createdAt: unknown): Bucket {
    return {
      name,
      access: normalizeAccess(data.access),
      region: data.region ?? "auto",
      sizeBytes: data.sizeBytes ?? 0,
      objects: data.objects ?? 0,
      createdAt: createdAt instanceof Date ? createdAt.toISOString() : String(createdAt ?? ""),
    };
  }
  return {
    async info(_ctx, ref) {
      return defaultStorageInfo(ref);
    },
    async listBuckets(_ctx, ref) {
      const rows = await db
        .select()
        .from(resourceItems)
        .where(and(eq(resourceItems.resourceRef, ref), eq(resourceItems.kind, "bucket")));
      return rows.map((r) => toBucket(r.name, (r.data ?? {}) as BucketData, r.createdAt));
    },
    async createBucket(_ctx, ref, input) {
      const access = normalizeAccess(input.access);
      const data: BucketData = { access, region: "auto", sizeBytes: 0, objects: 0 };
      await db
        .insert(resourceItems)
        .values({ resourceRef: ref, kind: "bucket", name: input.name, data })
        .onConflictDoNothing();
      return toBucket(input.name, data, new Date().toISOString());
    },
    async setBucketAccess(_ctx, ref, name, access) {
      const a = normalizeAccess(access);
      const [cur] = await db
        .select()
        .from(resourceItems)
        .where(and(eq(resourceItems.resourceRef, ref), eq(resourceItems.kind, "bucket"), eq(resourceItems.name, name)))
        .limit(1);
      const prev = (cur?.data ?? {}) as BucketData;
      const data: BucketData = { access: a, region: prev.region ?? "auto", sizeBytes: prev.sizeBytes ?? 0, objects: prev.objects ?? 0 };
      await db
        .insert(resourceItems)
        .values({ resourceRef: ref, kind: "bucket", name, data })
        .onConflictDoUpdate({
          target: [resourceItems.resourceRef, resourceItems.kind, resourceItems.name],
          set: { data },
        });
      return toBucket(name, data, cur?.createdAt ?? new Date().toISOString());
    },
    async deleteBucket(_ctx, ref, name) {
      await db
        .delete(resourceItems)
        .where(and(eq(resourceItems.resourceRef, ref), eq(resourceItems.kind, "bucket"), eq(resourceItems.name, name)));
    },
  };
}

export function dbObjectStorage(db: Db): ObjectStorageManager {
  return { id: "db:object-storage", serviceType: "object-storage", storage: bucketOps(db) };
}
