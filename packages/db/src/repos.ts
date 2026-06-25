/**
 * Repositorios con scoping. La capa de app pasa los tenantIds del subárbol
 * (TenantTree.subtree) y el repo acota la query. El control plane consume esto
 * como su puerto `Repo` (compatibilidad estructural, sin acoplar db→control-plane).
 */
import { inArray, eq, and, count } from "drizzle-orm";
import type {
  LoadedPlan, ServiceTypeKey, Limits, EffectiveEntitlements, ProvisionedResource,
} from "@paneli/core";
import type { Db } from "./client";
import {
  subscriptions, tenants, users, memberships, plans, planEntitlements, subscriptionEntitlements,
  invoices, resources, nodes, resourceItems,
} from "./schema";

// ── Auth ↔ tenancy ────────────────────────────────────────────────────────────

/** Membresía (tenant + rol) de un usuario, para derivar el Actor de la sesión. */
export async function membershipForUser(db: Db, userId: string): Promise<{ tenantId: string; role: string } | null> {
  const [m] = await db
    .select({ tenantId: memberships.tenantId, role: memberships.role })
    .from(memberships)
    .where(eq(memberships.userId, userId))
    .limit(1);
  return m ?? null;
}

/** Bootstrap al registrarse: cada usuario nuevo obtiene su propio tenant owner
 *  y es su owner_admin (modelo SaaS: te registras → tienes tu propio panel/org).
 *  Resellers/clientes dentro de ese org se crean luego por invitación. */
export async function bootstrapMembership(db: Db, userId: string): Promise<void> {
  const ownerId = crypto.randomUUID();
  await db.insert(tenants).values({ id: ownerId, parentId: null, kind: "owner", name: "Mi Hosting" });
  await db.insert(memberships).values({ tenantId: ownerId, userId, role: "owner_admin" });
}

/** Todos los tenants (id+parentId) para construir el TenantTree (scoping). */
export async function listTenants(db: Db): Promise<{ id: string; parentId: string | null }[]> {
  return db.select({ id: tenants.id, parentId: tenants.parentId }).from(tenants);
}

// ── Repos del alta (implementan las deps de subscribeAndProvision) ────────────

export async function loadPlanWithEntitlements(db: Db, planId: string): Promise<LoadedPlan> {
  const [p] = await db.select().from(plans).where(eq(plans.id, planId));
  if (!p) throw new Error(`plan no encontrado: ${planId}`);
  const ents = await db
    .select({ serviceType: planEntitlements.serviceType, limits: planEntitlements.limits })
    .from(planEntitlements)
    .where(eq(planEntitlements.planId, planId));
  return {
    id: p.id,
    tenantId: p.tenantId,
    name: p.name,
    price: Number(p.price),
    currency: p.currency,
    entitlements: ents.map((e) => ({
      serviceType: e.serviceType as ServiceTypeKey,
      limits: (e.limits ?? {}) as Limits,
    })),
  };
}

export async function createSubscription(
  db: Db,
  i: { tenantId: string; customerId: string; planId: string },
): Promise<{ id: string }> {
  const [row] = await db.insert(subscriptions).values(i).returning({ id: subscriptions.id });
  return { id: row!.id };
}

export async function saveSubscriptionEntitlements(
  db: Db,
  subscriptionId: string,
  eff: EffectiveEntitlements,
): Promise<void> {
  const rows = Object.entries(eff)
    .filter(([, limits]) => limits)
    .map(([serviceType, limits]) => ({ subscriptionId, serviceType, effectiveLimits: limits as Limits }));
  if (rows.length) await db.insert(subscriptionEntitlements).values(rows);
}

export async function createInvoice(
  db: Db,
  i: { subscriptionId: string; tenantId: string; total: number; currency: string; lines: unknown },
): Promise<{ id: string }> {
  const [row] = await db
    .insert(invoices)
    .values({
      subscriptionId: i.subscriptionId,
      tenantId: i.tenantId,
      amount: String(i.total),
      currency: i.currency,
      lines: i.lines,
      status: "open",
    })
    .returning({ id: invoices.id });
  return { id: row!.id };
}

export async function setSubscriptionStatus(db: Db, id: string, status: string): Promise<void> {
  // El caller (máquina de estados) solo pasa estados válidos del enum.
  await db.update(subscriptions).set({ status: status as "active" }).where(eq(subscriptions.id, id));
}

export async function createResources(
  db: Db,
  subscriptionId: string,
  list: ProvisionedResource[],
): Promise<void> {
  if (list.length === 0) return;
  await db.insert(resources).values(
    list.map((r) => ({
      subscriptionId,
      serviceType: r.serviceType,
      driver: r.driver,
      status: (r.status === "active" ? "active" : "error") as "active" | "error",
      nodeId: r.nodeId ?? null,
      externalRef: r.externalRef ?? null,
    })),
  );
}

// ── Recursos por Tipo de Servicio (módulos del panel de cliente; docs/08) ──────

export interface ResourceSummary {
  id: string;
  label: string;
  status: string;
}
export interface ResourceCtx extends ResourceSummary {
  externalRef: string;
  agent: { agentUrl: string; agentToken: string } | null;
}

/** Recursos de un tipo en el alcance (suscripción en el subárbol). Mismo criterio
 *  de scoping que las suscripciones. */
export async function listResourcesOfType(
  db: Db,
  tenantIds: string[],
  serviceType: string,
): Promise<ResourceSummary[]> {
  if (tenantIds.length === 0) return [];
  const rows = await db
    .select({ id: resources.id, externalRef: resources.externalRef, status: resources.status })
    .from(resources)
    .innerJoin(subscriptions, eq(resources.subscriptionId, subscriptions.id))
    .where(and(eq(resources.serviceType, serviceType), inArray(subscriptions.tenantId, tenantIds)));
  return rows.map((r) => ({ id: r.id, label: r.externalRef ?? r.id.slice(0, 8), status: r.status }));
}

/** Un recurso de un tipo por id, acotado al alcance, con el contexto del agente
 *  del Nodo (si lo tiene). Devuelve null si está fuera de alcance. */
export async function getResourceOfType(
  db: Db,
  resourceId: string,
  tenantIds: string[],
  serviceType: string,
): Promise<ResourceCtx | null> {
  if (tenantIds.length === 0) return null;
  const [r] = await db
    .select({
      id: resources.id,
      externalRef: resources.externalRef,
      status: resources.status,
      agentUrl: nodes.agentUrl,
      agentToken: nodes.agentToken,
    })
    .from(resources)
    .innerJoin(subscriptions, eq(resources.subscriptionId, subscriptions.id))
    .leftJoin(nodes, eq(resources.nodeId, nodes.id))
    .where(
      and(eq(resources.id, resourceId), eq(resources.serviceType, serviceType), inArray(subscriptions.tenantId, tenantIds)),
    )
    .limit(1);
  if (!r) return null;
  const agent = r.agentUrl && r.agentToken ? { agentUrl: r.agentUrl, agentToken: r.agentToken } : null;
  return { id: r.id, label: r.externalRef ?? r.id.slice(0, 8), status: r.status, externalRef: r.externalRef ?? "", agent };
}

export const listWebResources = (db: Db, tenantIds: string[]) => listResourcesOfType(db, tenantIds, "web");
export const getWebResource = (db: Db, resourceId: string, tenantIds: string[]) =>
  getResourceOfType(db, resourceId, tenantIds, "web");
export const listEmailResources = (db: Db, tenantIds: string[]) => listResourcesOfType(db, tenantIds, "email");
export const getEmailResource = (db: Db, resourceId: string, tenantIds: string[]) =>
  getResourceOfType(db, resourceId, tenantIds, "email");

/** Garantiza un recurso de ejemplo del tipo dado bajo el tenant (idempotente):
 *  reusa una suscripción del tenant o crea plan starter + suscripción. Onboarding
 *  para explorar el panel sin Nodo real. Escalón hacia el alta real (docs/08). */
export async function ensureSampleResource(
  db: Db,
  tenantId: string,
  userId: string,
  serviceType: string,
  driver: string,
  refPrefix: string,
  limits?: Record<string, number>,
): Promise<string> {
  const existing = await listResourcesOfType(db, [tenantId], serviceType);
  if (existing[0]) return existing[0].id;
  const [found] = await db
    .select({ id: subscriptions.id })
    .from(subscriptions)
    .where(eq(subscriptions.tenantId, tenantId))
    .limit(1);
  let subId = found?.id;
  if (!subId) {
    const [plan] = await db
      .insert(plans)
      .values({ tenantId, name: "Starter (ejemplo)", price: "0" })
      .returning({ id: plans.id });
    const [newSub] = await db
      .insert(subscriptions)
      .values({ tenantId, customerId: userId, planId: plan!.id, status: "active" })
      .returning({ id: subscriptions.id });
    subId = newSub!.id;
  }
  // Límites del plan de ejemplo (entitlements) → el panel los aplica como cuota.
  if (limits) {
    await db
      .insert(subscriptionEntitlements)
      .values({ subscriptionId: subId!, serviceType, effectiveLimits: limits })
      .onConflictDoNothing();
  }
  const [res] = await db
    .insert(resources)
    .values({ subscriptionId: subId!, serviceType, driver, status: "active", externalRef: `${refPrefix}-${tenantId}` })
    .returning({ id: resources.id });
  return res!.id;
}

export const ensureSampleWebAccount = (db: Db, tenantId: string, userId: string) =>
  ensureSampleResource(db, tenantId, userId, "web", "agent:web", "sample", { sites: 3, databases: 2 });
export const ensureSampleEmailAccount = (db: Db, tenantId: string, userId: string) =>
  ensureSampleResource(db, tenantId, userId, "email", "agent:email", "mail", { mailboxes: 5 });

/** Cuota de una dimensión: límite del entitlement del Recurso (subscription) +
 *  uso actual (items del tipo dado). `limit: null` = sin límite (ilimitado). */
export async function itemQuota(
  db: Db,
  resourceId: string,
  externalRef: string,
  serviceType: string,
  kind: string,
  dimension: string,
): Promise<{ used: number; limit: number | null }> {
  const [ent] = await db
    .select({ limits: subscriptionEntitlements.effectiveLimits })
    .from(resources)
    .innerJoin(
      subscriptionEntitlements,
      and(
        eq(subscriptionEntitlements.subscriptionId, resources.subscriptionId),
        eq(subscriptionEntitlements.serviceType, serviceType),
      ),
    )
    .where(eq(resources.id, resourceId))
    .limit(1);
  const lim = ent ? (ent.limits as Record<string, number>)[dimension] : undefined;
  const [c] = await db
    .select({ n: count() })
    .from(resourceItems)
    .where(and(eq(resourceItems.resourceRef, externalRef), eq(resourceItems.kind, kind)));
  return { used: Number(c?.n ?? 0), limit: typeof lim === "number" ? lim : null };
}

export const siteQuota = (db: Db, resourceId: string, externalRef: string) =>
  itemQuota(db, resourceId, externalRef, "web", "site", "sites");

export const listVpsResources = (db: Db, tenantIds: string[]) => listResourcesOfType(db, tenantIds, "vps");
export const getVpsResource = (db: Db, resourceId: string, tenantIds: string[]) =>
  getResourceOfType(db, resourceId, tenantIds, "vps");
export const ensureSampleVps = (db: Db, tenantId: string, userId: string) =>
  ensureSampleResource(db, tenantId, userId, "vps", "provider:vps", "vps");

export const listDomainResources = (db: Db, tenantIds: string[]) => listResourcesOfType(db, tenantIds, "domain");
export const getDomainResource = (db: Db, resourceId: string, tenantIds: string[]) =>
  getResourceOfType(db, resourceId, tenantIds, "domain");

/** Registra (simulado) un dominio en el portafolio del tenant. Los dominios son
 *  globalmente únicos (un registrante): si ya existe en otro tenant → `taken`. Si
 *  ya es tuyo, idempotente. externalRef = el nombre del dominio (clave única). */
export async function registerDomain(
  db: Db,
  tenantId: string,
  userId: string,
  domain: string,
): Promise<{ id: string; taken: boolean }> {
  const [g] = await db
    .select({ id: resources.id, owner: subscriptions.tenantId })
    .from(resources)
    .innerJoin(subscriptions, eq(resources.subscriptionId, subscriptions.id))
    .where(and(eq(resources.serviceType, "domain"), eq(resources.externalRef, domain)))
    .limit(1);
  if (g) return { id: g.id, taken: g.owner !== tenantId };

  const [found] = await db
    .select({ id: subscriptions.id })
    .from(subscriptions)
    .where(eq(subscriptions.tenantId, tenantId))
    .limit(1);
  let subId = found?.id;
  if (!subId) {
    const [plan] = await db
      .insert(plans)
      .values({ tenantId, name: "Dominios (ejemplo)", price: "0" })
      .returning({ id: plans.id });
    const [newSub] = await db
      .insert(subscriptions)
      .values({ tenantId, customerId: userId, planId: plan!.id, status: "active" })
      .returning({ id: subscriptions.id });
    subId = newSub!.id;
  }
  const [res] = await db
    .insert(resources)
    .values({ subscriptionId: subId!, serviceType: "domain", driver: "registrar:demo", status: "active", externalRef: domain })
    .returning({ id: resources.id });
  return { id: res!.id, taken: false };
}

// ── Datos demo para el panel (jerarquía owner → reseller → clientes) ──────────
export const DEMO = {
  owner: "10000000-0000-0000-0000-000000000000",
  reseller: "20000000-0000-0000-0000-000000000000",
  plan: "30000000-0000-0000-0000-000000000000",
};

/** Siembra una jerarquía demo si no existe ya. Idempotente. */
export async function seedDemo(db: Db): Promise<boolean> {
  const [ex] = await db.select({ id: tenants.id }).from(tenants).where(eq(tenants.id, DEMO.owner));
  if (ex) return false;
  await db
    .insert(users)
    .values([
      { id: "demo-a", email: "a@demo.dev" },
      { id: "demo-b", email: "b@demo.dev" },
      { id: "demo-c", email: "c@demo.dev" },
    ])
    .onConflictDoNothing();
  await db.insert(tenants).values([
    { id: DEMO.owner, parentId: null, kind: "owner", name: "Bezenti (Owner)" },
    { id: DEMO.reseller, parentId: DEMO.owner, kind: "reseller", name: "Reseller Uno" },
  ]);
  await db.insert(plans).values({ id: DEMO.plan, tenantId: DEMO.owner, name: "Negocio", price: "49" });
  const subs = await db
    .insert(subscriptions)
    .values([
      { tenantId: DEMO.owner, customerId: "demo-a", planId: DEMO.plan, status: "active" },
      { tenantId: DEMO.owner, customerId: "demo-b", planId: DEMO.plan, status: "active" },
      { tenantId: DEMO.reseller, customerId: "demo-c", planId: DEMO.plan, status: "active" },
    ])
    .returning({ id: subscriptions.id });
  // Una cuenta de hosting `web` demo (sin Nodo → en vivo el panel usa demoSiteOps).
  await db.insert(resources).values({
    subscriptionId: subs[0]!.id,
    serviceType: "web",
    driver: "agent:web",
    status: "active",
    externalRef: "demo-acct",
  });
  return true;
}

export function subscriptionsRepo(db: Db) {
  return {
    async listSubscriptions(tenantIds: string[]): Promise<{ id: string; tenantId: string }[]> {
      if (tenantIds.length === 0) return [];
      const rows = await db
        .select({ id: subscriptions.id, tenantId: subscriptions.tenantId })
        .from(subscriptions)
        .where(inArray(subscriptions.tenantId, tenantIds));
      return rows;
    },
    listWebResources: (tenantIds: string[]) => listWebResources(db, tenantIds),
    getWebResource: (resourceId: string, tenantIds: string[]) => getWebResource(db, resourceId, tenantIds),
    listEmailResources: (tenantIds: string[]) => listEmailResources(db, tenantIds),
    getEmailResource: (resourceId: string, tenantIds: string[]) => getEmailResource(db, resourceId, tenantIds),
    listDomainResources: (tenantIds: string[]) => listDomainResources(db, tenantIds),
    getDomainResource: (resourceId: string, tenantIds: string[]) => getDomainResource(db, resourceId, tenantIds),
    listVpsResources: (tenantIds: string[]) => listVpsResources(db, tenantIds),
    getVpsResource: (resourceId: string, tenantIds: string[]) => getVpsResource(db, resourceId, tenantIds),
  };
}
