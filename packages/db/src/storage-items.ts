/**
 * ObjectStorageManager `db:object-storage`: metadatos de cada bucket en una fila de
 * `resource_items` (kind `bucket`, name = nombre del bucket). Ultra liviano: no
 * guarda objetos ni proxia bytes; el dato real vive en R2/S3/MinIO (driver real).
 * docs/15, D-013.
 */
import { and, eq } from "drizzle-orm";
import type {
  ObjectStorageManager, BucketOps, Bucket, BucketAccess, AccessKeyOps, AccessKey, NewAccessKey,
} from "@paneli/core";
import { defaultStorageInfo, normalizeAccess } from "@paneli/core";
import type { Db } from "./client";
import { resourceItems } from "./schema";

/** Cifrado de secretos inyectado desde el worker (mismo patrón que el token de
 *  agente): el core/db no conoce `SECRETS_KEY`. Sin él, se guarda en claro. */
export interface StorageCrypto {
  encrypt?: (plain: string) => Promise<string>;
}

/** Bytes aleatorios en hex (Web Crypto, disponible en Workers/Node/CI). */
function randomHex(bytes: number): string {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
}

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

function keyOps(db: Db, crypto_: StorageCrypto): AccessKeyOps {
  return {
    async listAccessKeys(_ctx, ref) {
      const rows = await db
        .select()
        .from(resourceItems)
        .where(and(eq(resourceItems.resourceRef, ref), eq(resourceItems.kind, "access-key")));
      return rows.map((r) => {
        const createdAt = r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt ?? "");
        return { accessKeyId: r.name, createdAt } satisfies AccessKey;
      });
    },
    async createAccessKey(_ctx, ref) {
      const accessKeyId = `AKIA${randomHex(8).toUpperCase()}`;
      const secretAccessKey = randomHex(24); // 48 hex chars
      const secretEnc = crypto_.encrypt ? await crypto_.encrypt(secretAccessKey) : secretAccessKey;
      await db
        .insert(resourceItems)
        .values({ resourceRef: ref, kind: "access-key", name: accessKeyId, data: { secretEnc } })
        .onConflictDoNothing();
      return { accessKeyId, secretAccessKey, createdAt: new Date().toISOString() } satisfies NewAccessKey;
    },
    async deleteAccessKey(_ctx, ref, accessKeyId) {
      await db
        .delete(resourceItems)
        .where(and(eq(resourceItems.resourceRef, ref), eq(resourceItems.kind, "access-key"), eq(resourceItems.name, accessKeyId)));
    },
  };
}

export function dbObjectStorage(db: Db, crypto_: StorageCrypto = {}): ObjectStorageManager {
  return {
    id: "db:object-storage",
    serviceType: "object-storage",
    storage: bucketOps(db),
    keys: keyOps(db, crypto_),
  };
}
