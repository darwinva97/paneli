import { describe, it, expect } from "vitest";
import {
  TenantTree, type ObjectStorageManager, type Bucket, type StorageInfo, type NewBucket,
  type BucketAccess, type AccessKey, type NewAccessKey, defaultStorageInfo, normalizeAccess,
} from "@paneli/core";
import { createApp, type Repo, type WebAccountCtx } from "./app";

const tree = new TenantTree([{ id: "owner", parentId: null }]);
const account: WebAccountCtx = { id: "s1", label: "storage-x", status: "active", externalRef: "storage-x", agent: null };

/** App de prueba: actor owner, un espacio `s1`, ObjectStorageManager local. */
function makeApp(opts: { itemQuota?: () => Promise<{ used: number; limit: number | null }> } = {}) {
  const buckets: Bucket[] = [];
  const accessKeys: NewAccessKey[] = [];
  const mgr: ObjectStorageManager = {
    id: "db:object-storage",
    serviceType: "object-storage",
    storage: {
      async info(): Promise<StorageInfo> {
        return defaultStorageInfo("storage-x");
      },
      async listBuckets() {
        return buckets;
      },
      async createBucket(_c, _r, input: NewBucket) {
        const b: Bucket = {
          name: input.name, access: normalizeAccess(input.access), region: "auto",
          sizeBytes: 0, objects: 0, createdAt: "2026-01-01T00:00:00Z",
        };
        buckets.push(b);
        return b;
      },
      async setBucketAccess(_c, _r, name, access: BucketAccess) {
        const b = buckets.find((x) => x.name === name)!;
        b.access = access;
        return b;
      },
      async deleteBucket(_c, _r, name) {
        const i = buckets.findIndex((x) => x.name === name);
        if (i >= 0) buckets.splice(i, 1);
      },
    },
    keys: {
      async listAccessKeys(): Promise<AccessKey[]> {
        return accessKeys.map((k) => ({ accessKeyId: k.accessKeyId, createdAt: k.createdAt }));
      },
      async createAccessKey(): Promise<NewAccessKey> {
        const k: NewAccessKey = {
          accessKeyId: `AKIA${accessKeys.length + 1}`,
          secretAccessKey: `supersecret-${accessKeys.length + 1}`,
          createdAt: "2026-01-01T00:00:00Z",
        };
        accessKeys.push(k);
        return k;
      },
      async deleteAccessKey(_c, _r, id) {
        const i = accessKeys.findIndex((x) => x.accessKeyId === id);
        if (i >= 0) accessKeys.splice(i, 1);
      },
    },
  };
  const repo: Repo = {
    async listSubscriptions() {
      return [];
    },
    async listObjectStorageResources(ids) {
      return ids.includes("owner") ? [{ id: "s1", label: "storage-x", status: "active" }] : [];
    },
    async getObjectStorageResource(id, ids) {
      return id === "s1" && ids.includes("owner") ? account : null;
    },
  };
  return createApp({
    version: "test",
    getTree: async () => tree,
    getActor: () => ({ userId: "u", tenantId: "owner", role: "owner_admin" }),
    getSessionActor: async () => ({ userId: "u", tenantId: "owner", role: "owner_admin" }),
    repo,
    resolveObjectStorageManager: () => mgr,
    ...(opts.itemQuota ? { itemQuota: opts.itemQuota } : {}),
  });
}

const form = (body: string) => ({
  method: "POST",
  headers: { "content-type": "application/x-www-form-urlencoded" },
  body,
});

describe("control-plane / módulo Object Storage (rutas)", () => {
  it("índice lista los espacios del alcance", async () => {
    const res = await makeApp().request("/panel/storage");
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('href="/panel/storage/s1"');
  });

  it("crear bucket y verlo (m=buckets)", async () => {
    const app = makeApp();
    const r = await app.request("/panel/storage/s1/buckets", form("name=mis-archivos&access=private"));
    expect(r.status).toBe(302);
    const html = await (await app.request("/panel/storage/s1?m=buckets")).text();
    expect(html).toContain("Buckets (1)");
    expect(html).toContain("mis-archivos");
  });

  it("alternar acceso a público persiste", async () => {
    const app = makeApp();
    await app.request("/panel/storage/s1/buckets", form("name=publico&access=private"));
    await app.request("/panel/storage/s1/buckets/publico/access", form("access=public"));
    const html = await (await app.request("/panel/storage/s1?m=buckets")).text();
    expect(html).toContain("público");
  });

  it("borrar bucket lo quita", async () => {
    const app = makeApp();
    await app.request("/panel/storage/s1/buckets", form("name=temporal&access=private"));
    await app.request("/panel/storage/s1/buckets/temporal/delete", form(""));
    const html = await (await app.request("/panel/storage/s1?m=buckets")).text();
    expect(html).toContain("Buckets (0)");
  });

  it("pestaña Conexión muestra el endpoint S3", async () => {
    const html = await (await makeApp().request("/panel/storage/s1?m=connect")).text();
    expect(html).toContain("s3.paneli.app");
  });

  it("espacio fuera de alcance → 404", async () => {
    expect((await makeApp().request("/panel/storage/nope")).status).toBe(404);
  });

  it("respeta la cuota del plan: al tope no crea bucket y muestra el límite", async () => {
    const app = makeApp({ itemQuota: async () => ({ used: 2, limit: 2 }) });
    await app.request("/panel/storage/s1/buckets", form("name=nuevo&access=private"));
    const html = await (await app.request("/panel/storage/s1?m=buckets")).text();
    expect(html).not.toContain("nuevo"); // no se creó
    expect(html).toContain("Buckets (2/2)");
    expect(html).toContain("Mejora el plan");
  });

  it("crear access key muestra el secreto UNA vez en la respuesta", async () => {
    const app = makeApp();
    const r = await app.request("/panel/storage/s1/keys", form(""));
    expect(r.status).toBe(200); // render directo (no redirect) para mostrar el secreto
    const html = await r.text();
    expect(html).toContain("AKIA1");
    expect(html).toContain("supersecret-1");
  });

  it("listar claves (m=keys) muestra el id pero NUNCA el secreto", async () => {
    const app = makeApp();
    await app.request("/panel/storage/s1/keys", form(""));
    const html = await (await app.request("/panel/storage/s1?m=keys")).text();
    expect(html).toContain("AKIA1");
    expect(html).not.toContain("supersecret-1");
  });

  it("revocar access key la elimina", async () => {
    const app = makeApp();
    await app.request("/panel/storage/s1/keys", form(""));
    await app.request("/panel/storage/s1/keys/AKIA1/delete", form(""));
    const html = await (await app.request("/panel/storage/s1?m=keys")).text();
    expect(html).not.toContain("AKIA1");
  });
});
