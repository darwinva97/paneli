/**
 * Módulo Emails (panel de cliente, docs ref Hostinger módulo 4). Un Recurso de
 * Tipo `email` = servicio de correo de un dominio. Capacidades de gestión por
 * concern (buzones, reenviadores, alias…), análogas al ManagementDriver de `web`
 * (D-012). Puertos PUROS — el core no conoce HTTP ni el agente.
 */
import type { AgentContext } from "./drivers";

export interface Mailbox {
  address: string;
  quotaMb: number;
}
export interface NewMailbox {
  address: string;
  password: string;
  quotaMb?: number;
}

/** Capacidad: buzones del servicio de correo. */
export interface MailboxOps {
  list(ctx: AgentContext, accountRef: string): Promise<Mailbox[]>;
  create(ctx: AgentContext, accountRef: string, input: NewMailbox): Promise<Mailbox>;
  delete(ctx: AgentContext, accountRef: string, address: string): Promise<void>;
}

export interface Forwarder {
  from: string;
  to: string;
}
/** Capacidad: reenviadores (forward de una dirección a otra). */
export interface ForwarderOps {
  list(ctx: AgentContext, accountRef: string): Promise<Forwarder[]>;
  create(ctx: AgentContext, accountRef: string, input: Forwarder): Promise<Forwarder>;
  delete(ctx: AgentContext, accountRef: string, from: string): Promise<void>;
}

export interface EmailAlias {
  alias: string;
  target: string;
}
/** Capacidad: alias de email (direcciones lógicas adicionales de un buzón). */
export interface AliasOps {
  list(ctx: AgentContext, accountRef: string): Promise<EmailAlias[]>;
  create(ctx: AgentContext, accountRef: string, input: EmailAlias): Promise<EmailAlias>;
  delete(ctx: AgentContext, accountRef: string, alias: string): Promise<void>;
}

/** Un EmailManager expone las capacidades que implementa (las demás `undefined`). */
export interface EmailManager {
  readonly id: string; // "agent:email" | "db:email"
  readonly serviceType: string; // "email"
  mailboxes?: MailboxOps;
  forwarders?: ForwarderOps;
  aliases?: AliasOps;
}

export const EMAIL_CAPABILITIES = ["mailboxes", "forwarders", "aliases"] as const;
export type EmailCapability = (typeof EMAIL_CAPABILITIES)[number];

export function emailCapabilities(m: EmailManager): EmailCapability[] {
  const bag = m as unknown as Record<string, unknown>;
  return EMAIL_CAPABILITIES.filter((k) => bag[k] != null);
}

/** Submódulos del sidebar contextual de un recurso de correo (divulgación
 *  progresiva; `ready:false` = "pronto" hasta su slice). */
export interface EmailSubmodule {
  key: string;
  label: string;
  cap?: EmailCapability;
  ready: boolean;
}

export const EMAIL_SUBMODULES: EmailSubmodule[] = [
  { key: "mailboxes", label: "Buzones", cap: "mailboxes", ready: true },
  { key: "forwarders", label: "Reenviadores", cap: "forwarders", ready: true },
  { key: "aliases", label: "Alias", cap: "aliases", ready: true },
  { key: "catchall", label: "Catch-all", ready: false },
  { key: "records", label: "Registros (MX/SPF/DKIM)", ready: false },
];
