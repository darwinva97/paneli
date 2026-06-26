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
  subscriptions, tenants, users, memberships, invitations, brands, plans, planEntitlements, subscriptionEntitlements,
  invoices, payments, resources, nodes, nodeCapabilities, resourceItems, paymentProofs, paymentInstructions,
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

/** Bootstrap al registrarse. Si hay una **invitación** pendiente para ese email,
 *  el usuario se une al tenant invitado con el rol indicado (cliente/reseller). Si
 *  no, obtiene su propio tenant owner (modelo SaaS: te registras → tu propio org). */
export async function bootstrapMembership(db: Db, userId: string, email?: string): Promise<void> {
  const e = (email ?? "").toLowerCase();
  if (e) {
    const [inv] = await db
      .select()
      .from(invitations)
      .where(and(eq(invitations.email, e), eq(invitations.used, false)))
      .limit(1);
    if (inv) {
      await db.insert(memberships).values({ tenantId: inv.tenantId, userId, role: inv.role });
      await db.update(invitations).set({ used: true }).where(eq(invitations.id, inv.id));
      return;
    }
  }
  const ownerId = crypto.randomUUID();
  await db.insert(tenants).values({ id: ownerId, parentId: null, kind: "owner", name: "Mi Hosting" });
  await db.insert(memberships).values({ tenantId: ownerId, userId, role: "owner_admin" });
}

// ── Equipo: invitaciones de clientes y resellers ──────────────────────────────

/** Invita por email a unirse a un tenant con un rol (al registrarse, lo honra el
 *  bootstrap). El email se normaliza a minúsculas. */
export async function createInvitation(
  db: Db,
  input: { tenantId: string; role: string; email: string },
): Promise<string> {
  const [i] = await db
    .insert(invitations)
    .values({ tenantId: input.tenantId, role: input.role as "customer", email: input.email.toLowerCase() })
    .returning({ id: invitations.id });
  return i!.id;
}

/** Invita un reseller: crea su tenant hijo (marca blanca) + invitación reseller_admin. */
export async function createResellerInvitation(
  db: Db,
  input: { parentTenantId: string; name: string; email: string },
): Promise<string> {
  const [child] = await db
    .insert(tenants)
    .values({ parentId: input.parentTenantId, kind: "reseller", name: input.name })
    .returning({ id: tenants.id });
  return createInvitation(db, { tenantId: child!.id, role: "reseller_admin", email: input.email });
}

export async function listInvitations(
  db: Db,
  tenantIds: string[],
): Promise<{ email: string; role: string; tenantId: string; used: boolean }[]> {
  if (tenantIds.length === 0) return [];
  return db
    .select({ email: invitations.email, role: invitations.role, tenantId: invitations.tenantId, used: invitations.used })
    .from(invitations)
    .where(inArray(invitations.tenantId, tenantIds));
}

export async function listMemberships(
  db: Db,
  tenantIds: string[],
): Promise<{ email: string; role: string; tenantId: string }[]> {
  if (tenantIds.length === 0) return [];
  return db
    .select({ email: users.email, role: memberships.role, tenantId: memberships.tenantId })
    .from(memberships)
    .innerJoin(users, eq(memberships.userId, users.id))
    .where(inArray(memberships.tenantId, tenantIds));
}

// ── White-label: marca por tenant ─────────────────────────────────────────────

export interface BrandInfo {
  displayName: string;
  locale: string;
  supportEmail: string | null;
  panelDomain: string | null;
  logoUrl: string | null;
  primaryColor: string | null;
}

const BRAND_COLS = {
  displayName: brands.displayName,
  locale: brands.locale,
  supportEmail: brands.supportEmail,
  panelDomain: brands.panelDomain,
  logoUrl: brands.logoUrl,
  colors: brands.colors,
};

function mapBrand(b: {
  displayName: string;
  locale: string;
  supportEmail: string | null;
  panelDomain: string | null;
  logoUrl: string | null;
  colors: unknown;
}): BrandInfo {
  const colors = (b.colors ?? {}) as { primary?: string };
  return {
    displayName: b.displayName,
    locale: b.locale,
    supportEmail: b.supportEmail,
    panelDomain: b.panelDomain,
    logoUrl: b.logoUrl,
    primaryColor: colors.primary ?? null,
  };
}

export async function getBrand(db: Db, tenantId: string): Promise<BrandInfo | null> {
  const [b] = await db.select(BRAND_COLS).from(brands).where(eq(brands.tenantId, tenantId)).limit(1);
  return b ? mapBrand(b) : null;
}

/** Resuelve la marca por su dominio de panel (white-label v2): sirve el login
 *  branded antes de identificarse. Hostname normalizado a minúsculas. */
export async function getBrandByDomain(db: Db, domain: string): Promise<BrandInfo | null> {
  const host = (domain ?? "").toLowerCase().trim();
  if (!host) return null;
  const [b] = await db.select(BRAND_COLS).from(brands).where(eq(brands.panelDomain, host)).limit(1);
  return b ? mapBrand(b) : null;
}

export async function upsertBrand(
  db: Db,
  input: {
    tenantId: string;
    displayName: string;
    supportEmail?: string;
    locale?: string;
    panelDomain?: string;
    logoUrl?: string;
    primaryColor?: string;
  },
): Promise<void> {
  const values = {
    displayName: input.displayName,
    supportEmail: input.supportEmail ?? null,
    locale: input.locale ?? "es",
    panelDomain: input.panelDomain ? input.panelDomain.toLowerCase().trim() : null,
    logoUrl: input.logoUrl ?? null,
    colors: input.primaryColor ? { primary: input.primaryColor } : null,
  };
  await db
    .insert(brands)
    .values({ tenantId: input.tenantId, ...values })
    .onConflictDoUpdate({ target: brands.tenantId, set: values });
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

// ── Infraestructura: Nodos (servidores con el agente) ─────────────────────────

export interface NodeRow {
  id: string;
  name: string;
  region: string | null;
  agentUrl: string | null;
  status: string;
  capabilities: string[];
}

/** Registra un Nodo (servidor con el agente) bajo el tenant + sus capacidades. */
export async function createNode(
  db: Db,
  input: { tenantId: string; name: string; region?: string; agentUrl: string; agentToken: string; capabilities: string[] },
): Promise<string> {
  const [n] = await db
    .insert(nodes)
    .values({
      tenantId: input.tenantId,
      name: input.name,
      region: input.region ?? null,
      agentUrl: input.agentUrl,
      agentToken: input.agentToken,
      status: "unknown",
    })
    .returning({ id: nodes.id });
  const caps = input.capabilities.filter(Boolean);
  if (caps.length) await db.insert(nodeCapabilities).values(caps.map((serviceType) => ({ nodeId: n!.id, serviceType })));
  return n!.id;
}

/** Nodos del alcance, con sus capacidades. */
export async function listNodes(db: Db, tenantIds: string[]): Promise<NodeRow[]> {
  if (tenantIds.length === 0) return [];
  const ns = await db
    .select({ id: nodes.id, name: nodes.name, region: nodes.region, agentUrl: nodes.agentUrl, status: nodes.status })
    .from(nodes)
    .where(inArray(nodes.tenantId, tenantIds));
  if (ns.length === 0) return [];
  const caps = await db
    .select()
    .from(nodeCapabilities)
    .where(inArray(nodeCapabilities.nodeId, ns.map((n) => n.id)));
  const byNode = new Map<string, string[]>();
  for (const c of caps) byNode.set(c.nodeId, [...(byNode.get(c.nodeId) ?? []), c.serviceType]);
  return ns.map((n) => ({ ...n, capabilities: byNode.get(n.id) ?? [] }));
}

/** Contexto de agente de un Nodo (para hacerle ping), acotado al alcance. */
export async function getNode(
  db: Db,
  nodeId: string,
  tenantIds: string[],
): Promise<{ id: string; agentUrl: string | null; agentToken: string | null } | null> {
  if (tenantIds.length === 0) return null;
  const [n] = await db
    .select({ id: nodes.id, agentUrl: nodes.agentUrl, agentToken: nodes.agentToken })
    .from(nodes)
    .where(and(eq(nodes.id, nodeId), inArray(nodes.tenantId, tenantIds)))
    .limit(1);
  return n ?? null;
}

export async function deleteNode(db: Db, nodeId: string, tenantIds: string[]): Promise<void> {
  if (tenantIds.length === 0) return;
  await db.delete(nodes).where(and(eq(nodes.id, nodeId), inArray(nodes.tenantId, tenantIds)));
}

export async function setNodeStatus(db: Db, nodeId: string, status: string): Promise<void> {
  await db.update(nodes).set({ status }).where(eq(nodes.id, nodeId));
}

/** Atacha un Nodo a un Recurso (ambos en el alcance): activa el path `agent:*`. */
export async function attachNode(db: Db, resourceId: string, nodeId: string, tenantIds: string[]): Promise<boolean> {
  if (tenantIds.length === 0) return false;
  const [n] = await db
    .select({ id: nodes.id })
    .from(nodes)
    .where(and(eq(nodes.id, nodeId), inArray(nodes.tenantId, tenantIds)))
    .limit(1);
  if (!n) return false;
  const [r] = await db
    .select({ id: resources.id })
    .from(resources)
    .innerJoin(subscriptions, eq(resources.subscriptionId, subscriptions.id))
    .where(and(eq(resources.id, resourceId), inArray(subscriptions.tenantId, tenantIds)))
    .limit(1);
  if (!r) return false;
  await db.update(resources).set({ nodeId }).where(eq(resources.id, resourceId));
  return true;
}

// ── Comercial: planes, alta (manual), facturas ────────────────────────────────

export interface PlanRow {
  id: string;
  name: string;
  price: number;
  currency: string;
  billingCycle: string;
  entitlements: { serviceType: string; limits: Record<string, number> }[];
}

export async function createPlan(
  db: Db,
  input: {
    tenantId: string;
    name: string;
    price: number;
    currency?: string;
    billingCycle?: string;
    entitlements: { serviceType: string; limits: Record<string, number> }[];
  },
): Promise<string> {
  const [p] = await db
    .insert(plans)
    .values({
      tenantId: input.tenantId,
      name: input.name,
      price: String(input.price),
      currency: input.currency ?? "PEN",
      billingCycle: (input.billingCycle ?? "monthly") as "monthly",
    })
    .returning({ id: plans.id });
  const ents = input.entitlements.filter((e) => e.serviceType);
  if (ents.length) {
    await db.insert(planEntitlements).values(ents.map((e) => ({ planId: p!.id, serviceType: e.serviceType, limits: e.limits })));
  }
  return p!.id;
}

export async function listPlans(db: Db, tenantIds: string[]): Promise<PlanRow[]> {
  if (tenantIds.length === 0) return [];
  const ps = await db.select().from(plans).where(inArray(plans.tenantId, tenantIds));
  if (ps.length === 0) return [];
  const ents = await db
    .select()
    .from(planEntitlements)
    .where(inArray(planEntitlements.planId, ps.map((p) => p.id)));
  const byPlan = new Map<string, { serviceType: string; limits: Record<string, number> }[]>();
  for (const e of ents) {
    byPlan.set(e.planId, [...(byPlan.get(e.planId) ?? []), { serviceType: e.serviceType, limits: (e.limits ?? {}) as Record<string, number> }]);
  }
  return ps.map((p) => ({
    id: p.id,
    name: p.name,
    price: Number(p.price),
    currency: p.currency,
    billingCycle: p.billingCycle,
    entitlements: byPlan.get(p.id) ?? [],
  }));
}

/** Alta manual: plan → suscripción (pending) + entitlements + factura (open). El
 *  cobro es out-of-band; al marcar la factura pagada se activa y se provisiona. */
export async function subscribeManual(
  db: Db,
  input: { sellerTenantId: string; customerId: string; planId: string },
): Promise<{ subscriptionId: string; invoiceId: string }> {
  const plan = await loadPlanWithEntitlements(db, input.planId);
  const sub = await createSubscription(db, {
    tenantId: input.sellerTenantId,
    customerId: input.customerId,
    planId: input.planId,
  });
  const eff: Record<string, Record<string, number>> = {};
  for (const e of plan.entitlements) eff[e.serviceType] = e.limits as Record<string, number>;
  await saveSubscriptionEntitlements(db, sub.id, eff as never);
  const inv = await createInvoice(db, {
    subscriptionId: sub.id,
    tenantId: input.sellerTenantId,
    total: plan.price,
    currency: plan.currency,
    lines: [{ desc: plan.name, amount: plan.price }],
  });
  return { subscriptionId: sub.id, invoiceId: inv.id };
}

export async function listInvoices(
  db: Db,
  tenantIds: string[],
  customerId?: string,
): Promise<{ id: string; amount: number; currency: string; status: string; subscriptionId: string | null }[]> {
  if (tenantIds.length === 0) return [];
  const cols = {
    id: invoices.id,
    amount: invoices.amount,
    currency: invoices.currency,
    status: invoices.status,
    subscriptionId: invoices.subscriptionId,
  };
  // Para un cliente, solo SUS facturas (por la suscripción); para admin, todo el alcance.
  const rows = customerId
    ? await db
        .select(cols)
        .from(invoices)
        .innerJoin(subscriptions, eq(invoices.subscriptionId, subscriptions.id))
        .where(and(inArray(invoices.tenantId, tenantIds), eq(subscriptions.customerId, customerId)))
    : await db.select(cols).from(invoices).where(inArray(invoices.tenantId, tenantIds));
  return rows.map((r) => ({ ...r, amount: Number(r.amount) }));
}

/** Marca una factura como pagada (gateway manual): paga → suscripción activa →
 *  provisiona un Recurso demo por cada entitlement. Idempotente. */
export async function payInvoiceManual(db: Db, invoiceId: string, tenantIds: string[]): Promise<boolean> {
  if (tenantIds.length === 0) return false;
  const [inv] = await db
    .select({ id: invoices.id, sub: invoices.subscriptionId, status: invoices.status, amount: invoices.amount })
    .from(invoices)
    .where(and(eq(invoices.id, invoiceId), inArray(invoices.tenantId, tenantIds)))
    .limit(1);
  if (!inv || !inv.sub) return false;
  if (inv.status === "paid") return true;

  await db.update(invoices).set({ status: "paid" }).where(eq(invoices.id, invoiceId));
  await db.insert(payments).values({ invoiceId, amount: inv.amount, status: "paid" });
  await db.update(subscriptions).set({ status: "active" }).where(eq(subscriptions.id, inv.sub));

  // Provisiona un Recurso (demo db:*) por cada tipo de servicio del plan.
  const ents = await db
    .select()
    .from(subscriptionEntitlements)
    .where(eq(subscriptionEntitlements.subscriptionId, inv.sub));
  for (const e of ents) {
    await db.insert(resources).values({
      subscriptionId: inv.sub,
      serviceType: e.serviceType,
      driver: `db:${e.serviceType}`,
      status: "active",
      externalRef: `${e.serviceType}-${inv.sub.slice(0, 8)}`,
    });
  }
  return true;
}

// ── Comprobantes de pago (transferencia bancaria + revisión manual, D-015) ─────

export interface PendingProofView {
  id: string;
  invoiceId: string;
  amount: number;
  currency: string;
  mime: string;
  note: string | null;
  createdAt: string;
}

/** El cliente adjunta un comprobante (foto/PDF en R2, `fileKey`) a una factura suya
 *  abierta. Verifica alcance y que no haya ya uno pendiente. Devuelve el id o null. */
export async function submitPaymentProof(
  db: Db,
  input: { invoiceId: string; tenantIds: string[]; fileKey: string; mime: string; sizeBytes: number; note?: string },
): Promise<string | null> {
  if (input.tenantIds.length === 0) return null;
  const [inv] = await db
    .select({ tenantId: invoices.tenantId, status: invoices.status })
    .from(invoices)
    .where(and(eq(invoices.id, input.invoiceId), inArray(invoices.tenantId, input.tenantIds)))
    .limit(1);
  if (!inv || inv.status === "paid" || inv.status === "void") return null;
  const [pend] = await db
    .select({ id: paymentProofs.id })
    .from(paymentProofs)
    .where(and(eq(paymentProofs.invoiceId, input.invoiceId), eq(paymentProofs.status, "pending")))
    .limit(1);
  if (pend) return pend.id; // ya hay uno en revisión (idempotente)
  const [row] = await db
    .insert(paymentProofs)
    .values({
      invoiceId: input.invoiceId, tenantId: inv.tenantId, fileKey: input.fileKey,
      mime: input.mime, sizeBytes: input.sizeBytes, note: input.note ?? null, status: "pending",
    })
    .returning({ id: paymentProofs.id });
  return row!.id;
}

/** Comprobantes pendientes en el alcance (cola de revisión del admin). */
export async function listPendingProofs(db: Db, tenantIds: string[]): Promise<PendingProofView[]> {
  if (tenantIds.length === 0) return [];
  const rows = await db
    .select({
      id: paymentProofs.id, invoiceId: paymentProofs.invoiceId, note: paymentProofs.note,
      mime: paymentProofs.mime, createdAt: paymentProofs.createdAt,
      amount: invoices.amount, currency: invoices.currency,
    })
    .from(paymentProofs)
    .innerJoin(invoices, eq(paymentProofs.invoiceId, invoices.id))
    .where(and(eq(paymentProofs.status, "pending"), inArray(paymentProofs.tenantId, tenantIds)));
  return rows.map((r) => ({
    id: r.id, invoiceId: r.invoiceId, amount: Number(r.amount), currency: r.currency, mime: r.mime, note: r.note,
    createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt ?? ""),
  }));
}

/** Ids de factura con comprobante pendiente (para marcar "en revisión" en la lista). */
export async function pendingProofInvoiceIds(db: Db, tenantIds: string[]): Promise<string[]> {
  if (tenantIds.length === 0) return [];
  const rows = await db
    .select({ invoiceId: paymentProofs.invoiceId })
    .from(paymentProofs)
    .where(and(eq(paymentProofs.status, "pending"), inArray(paymentProofs.tenantId, tenantIds)));
  return rows.map((r) => r.invoiceId);
}

/** Referencia del archivo del comprobante (clave R2 + mime), acotada al alcance. */
export async function getProofFileRef(
  db: Db, proofId: string, tenantIds: string[],
): Promise<{ fileKey: string; mime: string } | null> {
  if (tenantIds.length === 0) return null;
  const [r] = await db
    .select({ fileKey: paymentProofs.fileKey, mime: paymentProofs.mime })
    .from(paymentProofs)
    .where(and(eq(paymentProofs.id, proofId), inArray(paymentProofs.tenantId, tenantIds)))
    .limit(1);
  return r ?? null;
}

/** Revisa un comprobante (solo admin): aprobar = paga la factura y aprovisiona;
 *  rechazar = la factura sigue abierta (el cliente puede reintentar). */
export async function reviewPaymentProof(
  db: Db, proofId: string, tenantIds: string[], decision: "approve" | "reject", reviewerId?: string,
): Promise<boolean> {
  if (tenantIds.length === 0) return false;
  const [p] = await db
    .select({ invoiceId: paymentProofs.invoiceId, status: paymentProofs.status })
    .from(paymentProofs)
    .where(and(eq(paymentProofs.id, proofId), inArray(paymentProofs.tenantId, tenantIds)))
    .limit(1);
  if (!p || p.status !== "pending") return false;
  await db
    .update(paymentProofs)
    .set({ status: decision === "approve" ? "approved" : "rejected", reviewedAt: new Date(), reviewedBy: reviewerId ?? null })
    .where(eq(paymentProofs.id, proofId));
  return decision === "approve" ? payInvoiceManual(db, p.invoiceId, tenantIds) : true;
}

/** Facturas (en el alcance) con un comprobante RECHAZADO (para avisar "reintenta"). */
export async function rejectedProofInvoiceIds(db: Db, tenantIds: string[]): Promise<string[]> {
  if (tenantIds.length === 0) return [];
  const rows = await db
    .select({ invoiceId: paymentProofs.invoiceId })
    .from(paymentProofs)
    .where(and(eq(paymentProofs.status, "rejected"), inArray(paymentProofs.tenantId, tenantIds)));
  return rows.map((r) => r.invoiceId);
}

/** Email del cliente + importe de la factura de un comprobante (para el aviso). */
export async function proofNotifyInfo(
  db: Db, proofId: string, tenantIds: string[],
): Promise<{ email: string; amount: number; currency: string } | null> {
  if (tenantIds.length === 0) return null;
  const [r] = await db
    .select({ email: users.email, amount: invoices.amount, currency: invoices.currency })
    .from(paymentProofs)
    .innerJoin(invoices, eq(paymentProofs.invoiceId, invoices.id))
    .innerJoin(subscriptions, eq(invoices.subscriptionId, subscriptions.id))
    .innerJoin(users, eq(subscriptions.customerId, users.id))
    .where(and(eq(paymentProofs.id, proofId), inArray(paymentProofs.tenantId, tenantIds)))
    .limit(1);
  return r && r.email ? { email: r.email, amount: Number(r.amount), currency: r.currency } : null;
}

// ── Instrucciones de pago por tenant (datos bancarios, D-015) ──────────────────

export async function getPaymentInstructions(db: Db, tenantId: string): Promise<string | null> {
  const [r] = await db
    .select({ body: paymentInstructions.body })
    .from(paymentInstructions)
    .where(eq(paymentInstructions.tenantId, tenantId))
    .limit(1);
  return r?.body ?? null;
}

export async function upsertPaymentInstructions(db: Db, tenantId: string, body: string): Promise<void> {
  await db
    .insert(paymentInstructions)
    .values({ tenantId, body, updatedAt: new Date() })
    .onConflictDoUpdate({ target: paymentInstructions.tenantId, set: { body, updatedAt: new Date() } });
}

export const listVpsResources = (db: Db, tenantIds: string[]) => listResourcesOfType(db, tenantIds, "vps");
export const getVpsResource = (db: Db, resourceId: string, tenantIds: string[]) =>
  getResourceOfType(db, resourceId, tenantIds, "vps");
export const ensureSampleVps = (db: Db, tenantId: string, userId: string) =>
  ensureSampleResource(db, tenantId, userId, "vps", "provider:vps", "vps");

export const listDomainResources = (db: Db, tenantIds: string[]) => listResourcesOfType(db, tenantIds, "domain");
export const getDomainResource = (db: Db, resourceId: string, tenantIds: string[]) =>
  getResourceOfType(db, resourceId, tenantIds, "domain");

export const listObjectStorageResources = (db: Db, tenantIds: string[]) =>
  listResourcesOfType(db, tenantIds, "object-storage");
export const getObjectStorageResource = (db: Db, resourceId: string, tenantIds: string[]) =>
  getResourceOfType(db, resourceId, tenantIds, "object-storage");
export const ensureSampleObjectStorage = (db: Db, tenantId: string, userId: string) =>
  ensureSampleResource(db, tenantId, userId, "object-storage", "managed:r2", "storage", { buckets: 5, storageGb: 10 });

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
    listObjectStorageResources: (tenantIds: string[]) => listObjectStorageResources(db, tenantIds),
    getObjectStorageResource: (resourceId: string, tenantIds: string[]) => getObjectStorageResource(db, resourceId, tenantIds),
  };
}
