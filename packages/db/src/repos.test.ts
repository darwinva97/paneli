/**
 * Integración (e2e de datos): scoping real contra Postgres. Solo corre si hay
 * DATABASE_URL (en CI hay un servicio Postgres; en local se omite).
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createPostgresDb } from "./client";
import { tenants, users, plans, subscriptions } from "./schema";
import { subscriptionsRepo, listTenants } from "./repos";

const url = process.env["DATABASE_URL"];

// UUIDs fijos (las PK son uuid).
const T = {
  owner: "11111111-1111-1111-1111-111111111111",
  X: "22222222-2222-2222-2222-222222222222",
  X1: "33333333-3333-3333-3333-333333333333",
  Y: "44444444-4444-4444-4444-444444444444",
};
const PLAN = "55555555-5555-5555-5555-555555555555";

describe.skipIf(!url)("subscriptionsRepo (integración Postgres)", () => {
  const db = createPostgresDb(url as string);

  beforeAll(async () => {
    await db.delete(subscriptions);
    await db.delete(plans);
    await db.delete(tenants);
    await db.delete(users);

    await db.insert(users).values({ id: "u1", email: "u1@test.dev" });
    await db.insert(tenants).values([
      { id: T.owner, parentId: null, kind: "owner", name: "Owner" },
      { id: T.X, parentId: T.owner, kind: "reseller", name: "X" },
      { id: T.X1, parentId: T.X, kind: "reseller", name: "X1" },
      { id: T.Y, parentId: T.owner, kind: "reseller", name: "Y" },
    ]);
    await db.insert(plans).values({ id: PLAN, tenantId: T.owner, name: "Plan", price: "10" });
    await db.insert(subscriptions).values([
      { tenantId: T.X, customerId: "u1", planId: PLAN },
      { tenantId: T.X1, customerId: "u1", planId: PLAN },
      { tenantId: T.Y, customerId: "u1", planId: PLAN },
    ]);
  });

  afterAll(async () => {
    await (db as unknown as { $client: { end: () => Promise<void> } }).$client.end();
  });

  it("acota a los tenantIds dados (no devuelve los de otro subárbol)", async () => {
    const repo = subscriptionsRepo(db);
    const rows = await repo.listSubscriptions([T.X, T.X1]);
    expect(rows.map((r) => r.tenantId).sort()).toEqual([T.X, T.X1].sort());
  });

  it("lista vacía si no hay tenantIds", async () => {
    const rows = await subscriptionsRepo(db).listSubscriptions([]);
    expect(rows).toEqual([]);
  });

  it("listTenants devuelve id+parentId (para construir el TenantTree)", async () => {
    const rows = await listTenants(db);
    const byId = Object.fromEntries(rows.map((r) => [r.id, r.parentId]));
    expect(rows).toHaveLength(4);
    expect(byId[T.owner]).toBeNull();
    expect(byId[T.X1]).toBe(T.X);
  });
});
