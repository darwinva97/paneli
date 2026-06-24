/**
 * Módulo Dominios (panel de cliente, docs ref Hostinger módulo 3). Un Recurso de
 * Tipo `domain` = un dominio registrado (externalRef = el nombre del dominio). Su
 * editor de zona reutiliza `DnsOps` (de management.ts); añade perfiles de contacto.
 * El registro/transferencia real necesita un registrador (fuera de v1: simulado).
 */
import type { AgentContext } from "./drivers";
import type { DnsOps } from "./management";

export interface ContactProfile {
  name: string;
  email: string;
  phone: string;
}
export interface NewContact {
  name: string;
  email: string;
  phone?: string;
}

/** Capacidad: perfiles de contacto del registrante. */
export interface ContactOps {
  list(ctx: AgentContext, accountRef: string): Promise<ContactProfile[]>;
  create(ctx: AgentContext, accountRef: string, input: NewContact): Promise<ContactProfile>;
  delete(ctx: AgentContext, accountRef: string, name: string): Promise<void>;
}

/** Un DomainManager expone las capacidades que implementa (las demás `undefined`). */
export interface DomainManager {
  readonly id: string; // "db:domain"
  readonly serviceType: string; // "domain"
  dns?: DnsOps;
  contacts?: ContactOps;
}

export const DOMAIN_CAPABILITIES = ["dns", "contacts"] as const;
export type DomainCapability = (typeof DOMAIN_CAPABILITIES)[number];

export function domainCapabilities(m: DomainManager): DomainCapability[] {
  const bag = m as unknown as Record<string, unknown>;
  return DOMAIN_CAPABILITIES.filter((k) => bag[k] != null);
}

export interface DomainSubmodule {
  key: string;
  label: string;
  cap?: DomainCapability;
  ready: boolean;
}

export const DOMAIN_SUBMODULES: DomainSubmodule[] = [
  { key: "overview", label: "Resumen", ready: true },
  { key: "dns", label: "DNS", cap: "dns", ready: true },
  { key: "contacts", label: "Contactos", cap: "contacts", ready: true },
  { key: "transfer", label: "Transferencia", ready: false },
];
