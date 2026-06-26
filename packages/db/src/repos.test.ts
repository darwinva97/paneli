/**
 * Integración (e2e de datos): scoping real contra Postgres. Solo corre si hay
 * DATABASE_URL (en CI hay un servicio Postgres; en local se omite).
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { eq } from "drizzle-orm";
import { subscribeAndProvision } from "@paneli/core";
import { createPostgresDb } from "./client";
import {
  tenants, users, plans, subscriptions, planEntitlements, subscriptionEntitlements,
  invoices, resources, nodes, nodeCapabilities,
} from "./schema";
import {
  subscriptionsRepo, listTenants, loadPlanWithEntitlements, createSubscription,
  saveSubscriptionEntitlements, createInvoice, setSubscriptionStatus, createResources,
  listWebResources, getWebResource, ensureSampleWebAccount, registerDomain, listDomainResources,
  itemQuota, createNode, listNodes, getNode, deleteNode, attachNode, setNodeStatus,
  createPlan, listPlans, subscribeManual, listInvoices, payInvoiceManual,
  submitPaymentProof, listPendingProofs, pendingProofInvoiceIds, getProofFileRef, reviewPaymentProof,
  rejectedProofInvoiceIds, proofNotifyInfo, getPaymentInstructions, upsertPaymentInstructions,
  createInvitation, createResellerInvitation, listInvitations, listMemberships,
  bootstrapMembership, membershipForUser, getBrand, getBrandByDomain, upsertBrand,
} from "./repos";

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

const A = {
  tenant: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
  node: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
  plan: "cccccccc-cccc-cccc-cccc-cccccccccccc",
};

describe.skipIf(!url)("alta de cliente end-to-end (integración Postgres)", () => {
  const db = createPostgresDb(url as string);

  beforeAll(async () => {
    for (const t of [resources, subscriptionEntitlements, invoices, subscriptions, planEntitlements, plans, nodeCapabilities, nodes, tenants, users]) {
      await db.delete(t);
    }
    await db.insert(users).values({ id: "altu", email: "alt@test.dev" });
    await db.insert(tenants).values({ id: A.tenant, parentId: null, kind: "owner", name: "T" });
    await db.insert(nodes).values({ id: A.node, tenantId: A.tenant, name: "n1", region: "sa-east", status: "ready", diskGbTotal: 100, ramMbTotal: 8000 });
    await db.insert(nodeCapabilities).values({ nodeId: A.node, serviceType: "web" });
    await db.insert(plans).values({ id: A.plan, tenantId: A.tenant, name: "Negocio", price: "49" });
    await db.insert(planEntitlements).values([
      { planId: A.plan, serviceType: "web", limits: { sites: 10, diskMb: 20000 } },
      { planId: A.plan, serviceType: "object-storage", limits: { buckets: 1, storageGb: 50 } },
    ]);
  });

  afterAll(async () => {
    await (db as unknown as { $client: { end: () => Promise<void> } }).$client.end();
  });

  it("pago OK persiste suscripción activa + factura + entitlements + recursos", async () => {
    const deps = {
      loadPlan: (id: string) => loadPlanWithEntitlements(db, id),
      createSubscription: (i: { tenantId: string; customerId: string; planId: string }) => createSubscription(db, i),
      saveEntitlements: (sid: string, eff: Record<string, unknown>) => saveSubscriptionEntitlements(db, sid, eff as never),
      createInvoice: (i: { subscriptionId: string; tenantId: string; total: number; currency: string; lines: unknown }) => createInvoice(db, i),
      setSubscriptionStatus: (id: string, s: string) => setSubscriptionStatus(db, id, s),
      candidates: async () => [{ id: A.node, region: "sa-east", capabilities: ["web"], freeDiskMb: 50000, freeRamMb: 8000 }],
      saveResources: (sid: string, rs: never[]) => createResources(db, sid, rs),
      gateway: {
        kind: "test",
        charge: async () => ({ txnId: "t", status: "paid" as const }),
        refund: async () => {},
        parseWebhook: async () => ({ type: "none" }),
      },
      provision: {
        onNode: async () => ({ externalRef: "web-ext" }),
        onManaged: async () => ({ externalRef: "bucket-ext" }),
        onDedicated: async () => ({ externalRef: "x", nodeId: "y" }),
        onAutoscale: async () => ({ externalRef: "x", nodeId: "y" }),
      },
      preferredRegion: "sa-east",
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const res = await subscribeAndProvision(deps as any, { tenantId: A.tenant, customerId: "altu", planId: A.plan });

    expect(res.status).toBe("active");

    const [sub] = await db.select().from(subscriptions).where(eq(subscriptions.id, res.subscriptionId));
    expect(sub?.status).toBe("active");

    const invs = await db.select().from(invoices).where(eq(invoices.subscriptionId, res.subscriptionId));
    expect(invs).toHaveLength(1);

    const ents = await db.select().from(subscriptionEntitlements).where(eq(subscriptionEntitlements.subscriptionId, res.subscriptionId));
    expect(ents).toHaveLength(2);

    const rs = await db.select().from(resources).where(eq(resources.subscriptionId, res.subscriptionId));
    expect(rs.map((r) => r.serviceType).sort()).toEqual(["object-storage", "web"]);
    const webRes = rs.find((r) => r.serviceType === "web");
    expect(webRes?.nodeId).toBe(A.node);
    expect(webRes?.externalRef).toBe("web-ext");
  });

  it("listWebResources/getWebResource exponen el recurso web con scoping (docs/08)", async () => {
    const list = await listWebResources(db, [A.tenant]);
    expect(list).toHaveLength(1);
    expect(list[0]?.label).toBe("web-ext");

    const got = await getWebResource(db, list[0]!.id, [A.tenant]);
    expect(got?.externalRef).toBe("web-ext");
    expect(got?.agent).toBeNull(); // el nodo de prueba no tiene agentUrl/token

    // Fuera de alcance → null.
    const other = "99999999-9999-9999-9999-999999999999";
    expect(await getWebResource(db, list[0]!.id, [other])).toBeNull();
    expect(await listWebResources(db, [other])).toEqual([]);
  });

  it("ensureSampleWebAccount es idempotente (no duplica si ya hay cuenta web)", async () => {
    const before = await listWebResources(db, [A.tenant]);
    expect(before.length).toBeGreaterThan(0);
    const id = await ensureSampleWebAccount(db, A.tenant, "altu");
    const after = await listWebResources(db, [A.tenant]);
    expect(after).toHaveLength(before.length); // no creó una nueva
    expect(before.map((r) => r.id)).toContain(id);
  });

  it("registerDomain: registra, es idempotente, y marca 'taken' para otro tenant", async () => {
    const r1 = await registerDomain(db, A.tenant, "altu", "miweb.com");
    expect(r1.taken).toBe(false);
    const r2 = await registerDomain(db, A.tenant, "altu", "miweb.com"); // idempotente
    expect(r2.id).toBe(r1.id);
    expect(r2.taken).toBe(false);

    // Otro tenant intenta el mismo dominio → no disponible (unicidad global).
    const other = "88888888-8888-8888-8888-888888888888";
    await db.insert(tenants).values({ id: other, parentId: null, kind: "owner", name: "Other" });
    const r3 = await registerDomain(db, other, "altu", "miweb.com");
    expect(r3.taken).toBe(true);

    expect((await listDomainResources(db, [A.tenant])).some((d) => d.label === "miweb.com")).toBe(true);
    expect(await listDomainResources(db, [other])).toEqual([]);
  });

  it("itemQuota lee el límite del entitlement web y el uso de sitios", async () => {
    const [r] = await db
      .select({ id: resources.id, ref: resources.externalRef })
      .from(resources)
      .where(eq(resources.serviceType, "web"))
      .limit(1);
    const q = await itemQuota(db, r!.id, r!.ref ?? "", "web", "site", "sites");
    expect(q.limit).toBe(10); // del planEntitlement del alta {sites:10}
    expect(q.used).toBe(0); // sin items kind=site para ese recurso
  });

  it("nodos: crear/listar/atachar (activa agente)/estado/borrar, con scoping", async () => {
    const nodeId = await createNode(db, {
      tenantId: A.tenant,
      name: "nodo-1",
      region: "sa-east",
      agentUrl: "https://n1.test",
      agentToken: "tok",
      capabilities: ["web", "db"],
    });
    const list = await listNodes(db, [A.tenant]);
    const n = list.find((x) => x.id === nodeId);
    expect(n?.capabilities.slice().sort()).toEqual(["db", "web"]);

    // Atachar al recurso web del alta → getWebResource trae el contexto del agente.
    const [r] = await db.select({ id: resources.id }).from(resources).where(eq(resources.serviceType, "web")).limit(1);
    expect(await attachNode(db, r!.id, nodeId, [A.tenant])).toBe(true);
    const ctx = await getWebResource(db, r!.id, [A.tenant]);
    expect(ctx?.agent).toEqual({ agentUrl: "https://n1.test", agentToken: "tok" });

    await setNodeStatus(db, nodeId, "online");
    expect((await listNodes(db, [A.tenant])).find((x) => x.id === nodeId)?.status).toBe("online");

    // Scoping: otro tenant no ve el nodo.
    expect(await getNode(db, nodeId, ["99999999-9999-9999-9999-999999999999"])).toBeNull();

    await deleteNode(db, nodeId, [A.tenant]);
    expect((await listNodes(db, [A.tenant])).some((x) => x.id === nodeId)).toBe(false);
  });

  it("comercial: crear plan → contratar (manual) → factura abierta → pagar activa + provisiona", async () => {
    const planId = await createPlan(db, {
      tenantId: A.tenant,
      name: "Plan Web",
      price: 49,
      currency: "PEN",
      billingCycle: "monthly",
      entitlements: [{ serviceType: "web", limits: { sites: 5 } }],
    });
    expect((await listPlans(db, [A.tenant])).some((p) => p.id === planId && p.name === "Plan Web")).toBe(true);

    const { subscriptionId, invoiceId } = await subscribeManual(db, {
      sellerTenantId: A.tenant,
      customerId: "altu",
      planId,
    });
    const inv = (await listInvoices(db, [A.tenant])).find((i) => i.id === invoiceId);
    expect(inv?.status).toBe("open");
    expect(inv?.amount).toBe(49);

    // Marcar pagada → suscripción activa + recurso web provisionado.
    expect(await payInvoiceManual(db, invoiceId, [A.tenant])).toBe(true);
    const [s] = await db.select({ status: subscriptions.status }).from(subscriptions).where(eq(subscriptions.id, subscriptionId));
    expect(s?.status).toBe("active");
    const provisioned = await db.select().from(resources).where(eq(resources.subscriptionId, subscriptionId));
    expect(provisioned.some((r) => r.serviceType === "web")).toBe(true);

    // Idempotente.
    expect(await payInvoiceManual(db, invoiceId, [A.tenant])).toBe(true);
  });

  it("transferencia: subir comprobante → en revisión → aprobar paga + aprovisiona (D-015)", async () => {
    const planId = await createPlan(db, {
      tenantId: A.tenant, name: "Plan Transf", price: 30, currency: "PEN", billingCycle: "monthly",
      entitlements: [{ serviceType: "email", limits: { mailboxes: 3 } }],
    });
    const { subscriptionId, invoiceId } = await subscribeManual(db, { sellerTenantId: A.tenant, customerId: "altu", planId });

    // Cliente sube el comprobante.
    const proofId = await submitPaymentProof(db, {
      invoiceId, tenantIds: [A.tenant], fileKey: "proofs/x/abc", mime: "image/png", sizeBytes: 1234, note: "op 555",
    });
    expect(proofId).toBeTruthy();
    // Reenviar es idempotente (mismo pendiente).
    expect(await submitPaymentProof(db, { invoiceId, tenantIds: [A.tenant], fileKey: "y", mime: "image/png", sizeBytes: 1 })).toBe(proofId);

    // Aparece en la cola de revisión + factura marcada "en revisión".
    expect((await listPendingProofs(db, [A.tenant])).some((p) => p.id === proofId)).toBe(true);
    expect(await pendingProofInvoiceIds(db, [A.tenant])).toContain(invoiceId);
    // El archivo es servible (scoped); fuera de alcance no.
    expect((await getProofFileRef(db, proofId!, [A.tenant]))?.fileKey).toBe("proofs/x/abc");
    expect(await getProofFileRef(db, proofId!, ["00000000-0000-0000-0000-000000000000"])).toBeNull();

    // Aprobar → factura pagada + suscripción activa + recurso aprovisionado.
    expect(await reviewPaymentProof(db, proofId!, [A.tenant], "approve", "admin1")).toBe(true);
    expect((await listInvoices(db, [A.tenant])).find((i) => i.id === invoiceId)?.status).toBe("paid");
    const [s] = await db.select({ status: subscriptions.status }).from(subscriptions).where(eq(subscriptions.id, subscriptionId));
    expect(s?.status).toBe("active");
    expect((await db.select().from(resources).where(eq(resources.subscriptionId, subscriptionId))).some((r) => r.serviceType === "email")).toBe(true);
    // Ya no está pendiente; revisar de nuevo no procede.
    expect(await pendingProofInvoiceIds(db, [A.tenant])).not.toContain(invoiceId);
    expect(await reviewPaymentProof(db, proofId!, [A.tenant], "approve")).toBe(false);
  });

  it("transferencia: rechazar marca 'reintenta'; datos bancarios round-trip; email del aviso", async () => {
    const planId = await createPlan(db, {
      tenantId: A.tenant, name: "Plan Rech", price: 20, currency: "PEN", billingCycle: "monthly",
      entitlements: [{ serviceType: "web", limits: { sites: 1 } }],
    });
    const { invoiceId } = await subscribeManual(db, { sellerTenantId: A.tenant, customerId: "altu", planId });
    const proofId = await submitPaymentProof(db, { invoiceId, tenantIds: [A.tenant], fileKey: "k", mime: "application/pdf", sizeBytes: 9 });

    // Email del cliente + importe (para el aviso).
    const info = await proofNotifyInfo(db, proofId!, [A.tenant]);
    expect(info?.amount).toBe(20);
    expect(info?.email).toBeTruthy();

    // Rechazar → la factura sigue abierta y aparece como rechazada (reintenta).
    expect(await reviewPaymentProof(db, proofId!, [A.tenant], "reject", "admin1")).toBe(true);
    expect((await listInvoices(db, [A.tenant])).find((i) => i.id === invoiceId)?.status).toBe("open");
    expect(await rejectedProofInvoiceIds(db, [A.tenant])).toContain(invoiceId);
    expect(await pendingProofInvoiceIds(db, [A.tenant])).not.toContain(invoiceId);

    // Datos bancarios por tenant (upsert + get).
    expect(await getPaymentInstructions(db, A.tenant)).toBeNull();
    await upsertPaymentInstructions(db, A.tenant, "BCP 123-456 · Titular: Mi SAC");
    expect(await getPaymentInstructions(db, A.tenant)).toBe("BCP 123-456 · Titular: Mi SAC");
    await upsertPaymentInstructions(db, A.tenant, "Actualizado");
    expect(await getPaymentInstructions(db, A.tenant)).toBe("Actualizado");
  });

  it("equipo: invitar cliente → al registrarse con ese email se une (no crea owner)", async () => {
    await db.insert(users).values({ id: "inv-cli", email: "cliente@x.com" });
    await createInvitation(db, { tenantId: A.tenant, role: "customer", email: "Cliente@X.com" }); // se normaliza
    await bootstrapMembership(db, "inv-cli", "cliente@x.com"); // simula el signup
    expect(await membershipForUser(db, "inv-cli")).toEqual({ tenantId: A.tenant, role: "customer" });
    expect((await listInvitations(db, [A.tenant])).find((i) => i.email === "cliente@x.com")?.used).toBe(true);
    expect((await listMemberships(db, [A.tenant])).some((x) => x.email === "cliente@x.com" && x.role === "customer")).toBe(true);
  });

  it("equipo: invitar reseller crea sub-tenant hijo + rol reseller_admin", async () => {
    await db.insert(users).values({ id: "inv-res", email: "ana@x.com" });
    await createResellerInvitation(db, { parentTenantId: A.tenant, name: "Hosting Ana", email: "ana@x.com" });
    await bootstrapMembership(db, "inv-res", "ana@x.com");
    const m = await membershipForUser(db, "inv-res");
    expect(m?.role).toBe("reseller_admin");
    const child = (await listTenants(db)).find((tn) => tn.id === m!.tenantId);
    expect(child?.parentId).toBe(A.tenant);
  });

  it("sin invitación, el bootstrap crea un tenant owner propio", async () => {
    await db.insert(users).values({ id: "solo", email: "solo@x.com" });
    await bootstrapMembership(db, "solo", "solo@x.com");
    expect((await membershipForUser(db, "solo"))?.role).toBe("owner_admin");
  });

  it("white-label: upsertBrand crea y actualiza la marca del tenant", async () => {
    expect(await getBrand(db, A.tenant)).toBeNull();
    await upsertBrand(db, { tenantId: A.tenant, displayName: "Hosting Ana", supportEmail: "a@x.com", locale: "en" });
    expect(await getBrand(db, A.tenant)).toEqual({
      displayName: "Hosting Ana", locale: "en", supportEmail: "a@x.com",
      panelDomain: null, logoUrl: null, primaryColor: null,
    });
    await upsertBrand(db, { tenantId: A.tenant, displayName: "Ana Cloud" }); // actualiza (locale default es)
    const b = await getBrand(db, A.tenant);
    expect(b?.displayName).toBe("Ana Cloud");
    expect(b?.locale).toBe("es");
    // v2: dominio + diseño (round-trip + resolución por Host, normalizado a minúsculas)
    await upsertBrand(db, {
      tenantId: A.tenant, displayName: "Ana Cloud",
      panelDomain: "Panel.Ana.COM", logoUrl: "https://ana.com/l.png", primaryColor: "#00aa88",
    });
    const b2 = await getBrand(db, A.tenant);
    expect(b2?.panelDomain).toBe("panel.ana.com");
    expect(b2?.logoUrl).toBe("https://ana.com/l.png");
    expect(b2?.primaryColor).toBe("#00aa88");
    expect((await getBrandByDomain(db, "panel.ana.com"))?.displayName).toBe("Ana Cloud");
    expect(await getBrandByDomain(db, "no-existe.com")).toBeNull();
  });
});
