/**
 * Interfaces de driver: las 3 familias de adaptadores que dan la extensibilidad
 * (docs DECISIONS D-006). Implementaciones concretas viven en packages/drivers.
 *
 *  - ComputeProvider  → crea VPS (Nodes) donde corre el agente
 *  - ManagedProvider  → crea recursos por API, sin Node (Neon/Upstash/S3…)
 *  - ServiceDriver    → provisiona un ServiceType en un Node, vía el agente
 *  - AppDriver        → instala una app del marketplace sobre un Resource
 *  - Gateway          → cobra (pasarela de pago) por tenant
 */

import type { ServiceTypeKey } from "./service-types";
import type { Limits } from "./entitlements";

export interface ProvisionResult {
  externalRef: string;
  /** Datos de conexión/credenciales a guardar cifrados en Resource.secretRef. */
  connection?: Record<string, unknown>;
}

// ── Infra: compute (VPS) ─────────────────────────────────────────────────────
export interface ServerSpec {
  region: string;
  size: string; // server type del proveedor
  name: string;
  /** Script cloud-init que instala el agente. */
  userData: string;
}

export interface ComputeProvider {
  readonly kind: string;
  create(spec: ServerSpec): Promise<{ externalId: string; ip: string }>;
  delete(externalId: string): Promise<void>;
  listServerTypes(): Promise<{ id: string; vcpu: number; memoryMb: number; diskGb: number; pricePerMonth?: number }[]>;
  listRegions(): Promise<{ id: string; label: string }[]>;
  snapshot?(externalId: string): Promise<string>;
}

// ── Infra: managed (sin Node) ────────────────────────────────────────────────
export interface ManagedProvider {
  readonly kind: string;
  /** Tipos de servicio que este proveedor puede entregar. */
  readonly provides: ServiceTypeKey[];
  provision(serviceType: ServiceTypeKey, spec: Record<string, unknown>): Promise<ProvisionResult>;
  deprovision(externalRef: string): Promise<void>;
  usage(externalRef: string): Promise<Limits>;
  rotateCredentials?(externalRef: string): Promise<Record<string, unknown>>;
}

// ── Servicio en Node (vía agente) ────────────────────────────────────────────
export interface ServiceDriver {
  readonly id: string; // p.ej. "agent:web"
  readonly serviceType: ServiceTypeKey;
  provision(ctx: AgentContext, spec: Record<string, unknown>): Promise<ProvisionResult>;
  deprovision(ctx: AgentContext, externalRef: string): Promise<void>;
  suspend?(ctx: AgentContext, externalRef: string): Promise<void>;
  resume?(ctx: AgentContext, externalRef: string): Promise<void>;
}

/** Cómo el control plane llama al agente de un Node (HTTP + token). */
export interface AgentContext {
  agentUrl: string;
  agentToken: string;
}

// ── Marketplace ──────────────────────────────────────────────────────────────
export interface AppDriver {
  readonly id: string; // p.ej. "app:wordpress"
  readonly requires: ServiceTypeKey[];
  install(ctx: AgentContext, params: Record<string, unknown>): Promise<{ adminUrl?: string }>;
  uninstall(ctx: AgentContext): Promise<void>;
  upgrade?(ctx: AgentContext, version: string): Promise<void>;
}

// ── Pasarelas de pago ────────────────────────────────────────────────────────
export interface ChargeResult {
  txnId: string;
  status: "paid" | "pending" | "failed";
  /** URL de pago para pasarelas con redirección (MercadoPago/PayPal Checkout). */
  redirectUrl?: string;
}

export interface Gateway {
  readonly kind: string; // culqi | stripe | mercadopago | paypal | manual
  charge(input: { amount: number; currency: string; customerRef: string; invoiceId: string }): Promise<ChargeResult>;
  refund(txnId: string, amount?: number): Promise<void>;
  /** Procesa un webhook entrante (request agnóstico al runtime) y devuelve el
   *  efecto a aplicar. El adaptador conoce el shape real del request. */
  parseWebhook(req: unknown): Promise<{ type: string; invoiceId?: string; txnId?: string; status?: string }>;
}
