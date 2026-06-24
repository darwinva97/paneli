/**
 * EmailManager `agent:email`: buzones, reenviadores y alias del servicio de correo
 * de un dominio, contra el agente del Nodo (módulo Emails, docs ref Hostinger).
 */
import type {
  EmailManager, MailboxOps, ForwarderOps, AliasOps, Mailbox, Forwarder, EmailAlias,
} from "@paneli/core";
import { agentRequest, type FetchFn } from "../agent/client";

const ep = (ref: string, sub: string) => `/clients/${encodeURIComponent(ref)}/${sub}`;

export function agentMailboxOps(fetchFn?: FetchFn): MailboxOps {
  return {
    list: (ctx, ref) => agentRequest<Mailbox[]>(ctx, ep(ref, "mailboxes"), "GET", undefined, fetchFn),
    create: (ctx, ref, input) => agentRequest<Mailbox>(ctx, ep(ref, "mailboxes"), "POST", input, fetchFn),
    async delete(ctx, ref, address) {
      await agentRequest(ctx, `${ep(ref, "mailboxes")}/${encodeURIComponent(address)}`, "DELETE", undefined, fetchFn);
    },
  };
}

export function agentForwarderOps(fetchFn?: FetchFn): ForwarderOps {
  return {
    list: (ctx, ref) => agentRequest<Forwarder[]>(ctx, ep(ref, "forwarders"), "GET", undefined, fetchFn),
    create: (ctx, ref, input) => agentRequest<Forwarder>(ctx, ep(ref, "forwarders"), "POST", input, fetchFn),
    async delete(ctx, ref, from) {
      await agentRequest(ctx, `${ep(ref, "forwarders")}/${encodeURIComponent(from)}`, "DELETE", undefined, fetchFn);
    },
  };
}

export function agentAliasOps(fetchFn?: FetchFn): AliasOps {
  return {
    list: (ctx, ref) => agentRequest<EmailAlias[]>(ctx, ep(ref, "aliases"), "GET", undefined, fetchFn),
    create: (ctx, ref, input) => agentRequest<EmailAlias>(ctx, ep(ref, "aliases"), "POST", input, fetchFn),
    async delete(ctx, ref, alias) {
      await agentRequest(ctx, `${ep(ref, "aliases")}/${encodeURIComponent(alias)}`, "DELETE", undefined, fetchFn);
    },
  };
}

export function agentEmailManagement(fetchFn?: FetchFn): EmailManager {
  return {
    id: "agent:email",
    serviceType: "email",
    mailboxes: agentMailboxOps(fetchFn),
    forwarders: agentForwarderOps(fetchFn),
    aliases: agentAliasOps(fetchFn),
  };
}
