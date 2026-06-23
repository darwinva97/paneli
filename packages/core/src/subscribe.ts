/**
 * Alta de cliente end-to-end (orquestación pura, dependencias inyectadas):
 * cargar plan → crear suscripción → factura → cobro → si pagó, transición a
 * activa + planificar provisioning + ejecutar + persistir recursos.
 *
 * Compone: entitlements + billing + subscription (FSM) + orchestration (plan) +
 * executor. No toca DB/HTTP directamente: el control plane inyecta las deps.
 */
import { computeEffectiveEntitlements, type PlanEntitlement, type EffectiveEntitlements } from "./entitlements";
import { buildInvoice, type InvoiceLine } from "./billing";
import { transition } from "./subscription";
import { planProvisioning } from "./orchestration";
import { executePlan, type ExecutorHandlers, type ProvisionedResource } from "./executor";
import type { NodeCandidate } from "./placement";
import type { Gateway } from "./drivers";

export interface LoadedPlan {
  id: string;
  tenantId: string;
  name: string;
  price: number;
  currency: string;
  entitlements: PlanEntitlement[];
}

export interface SubscribeInput {
  tenantId: string;
  customerId: string;
  planId: string;
}

export interface SubscribeDeps {
  loadPlan(planId: string): Promise<LoadedPlan>;
  createSubscription(i: { tenantId: string; customerId: string; planId: string }): Promise<{ id: string }>;
  saveEntitlements(subscriptionId: string, eff: EffectiveEntitlements): Promise<void>;
  createInvoice(i: {
    subscriptionId: string;
    tenantId: string;
    total: number;
    currency: string;
    lines: InvoiceLine[];
  }): Promise<{ id: string }>;
  setSubscriptionStatus(subscriptionId: string, status: string): Promise<void>;
  candidates(tenantId: string): Promise<NodeCandidate[]>;
  saveResources(subscriptionId: string, resources: ProvisionedResource[]): Promise<void>;
  gateway: Gateway;
  provision: ExecutorHandlers;
  preferredRegion?: string;
}

export interface SubscribeResult {
  subscriptionId: string;
  status: string;
  invoiceId: string;
  resources: ProvisionedResource[];
  /** URL de pago si la pasarela redirige (p. ej. MercadoPago). */
  redirectUrl?: string;
}

export async function subscribeAndProvision(deps: SubscribeDeps, input: SubscribeInput): Promise<SubscribeResult> {
  const plan = await deps.loadPlan(input.planId);
  const eff = computeEffectiveEntitlements(plan.entitlements);

  const sub = await deps.createSubscription({
    tenantId: input.tenantId,
    customerId: input.customerId,
    planId: plan.id,
  });
  await deps.saveEntitlements(sub.id, eff);

  const invoice = buildInvoice({ name: plan.name, price: plan.price, currency: plan.currency });
  const inv = await deps.createInvoice({
    subscriptionId: sub.id,
    tenantId: input.tenantId,
    total: invoice.total,
    currency: invoice.currency,
    lines: invoice.lines,
  });

  const charge = await deps.gateway.charge({
    amount: invoice.total,
    currency: invoice.currency,
    customerRef: input.customerId,
    invoiceId: inv.id,
  });

  // Pago no inmediato (manual o redirección tipo MercadoPago): el alta queda
  // pendiente hasta que el webhook confirme. Si hay URL de pago, se devuelve.
  if (charge.status !== "paid") {
    return {
      subscriptionId: sub.id,
      status: "pending",
      invoiceId: inv.id,
      resources: [],
      ...(charge.redirectUrl ? { redirectUrl: charge.redirectUrl } : {}),
    };
  }

  const next = transition("pending", "activate"); // → active, effect provision
  await deps.setSubscriptionStatus(sub.id, next.status);

  const candidates = await deps.candidates(input.tenantId);
  const plan2 = planProvisioning(eff, candidates, deps.preferredRegion ? { preferredRegion: deps.preferredRegion } : {});
  const resources = await executePlan(plan2, deps.provision);
  await deps.saveResources(sub.id, resources);

  return { subscriptionId: sub.id, status: next.status, invoiceId: inv.id, resources };
}
