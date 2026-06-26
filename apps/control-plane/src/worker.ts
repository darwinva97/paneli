/**
 * Entrypoint de Cloudflare Workers. Wiring real: Neon (Database port) + better-auth
 * (email/contraseña + plugin admin) montado en /api/auth/*, repos, y el Actor del
 * panel derivado de la sesión (better-auth → membresía).
 */
import {
  createNeonDb, subscriptionsRepo, listTenants, seedDemo, membershipForUser, bootstrapMembership,
  ensureSampleWebAccount, dbWebManagement, ensureSampleEmailAccount, dbEmailManagement,
  dbDomainManagement, registerDomain, dbVpsManagement, ensureSampleVps, siteQuota, itemQuota,
  dbObjectStorage, ensureSampleObjectStorage,
  createNode, listNodes, getNode, deleteNode, attachNode, setNodeStatus,
  createPlan, listPlans, subscribeManual, listInvoices, payInvoiceManual,
  submitPaymentProof, listPendingProofs, pendingProofInvoiceIds, getProofFileRef, reviewPaymentProof,
  rejectedProofInvoiceIds, proofNotifyInfo, getPaymentInstructions, upsertPaymentInstructions,
  createInvitation, createResellerInvitation, listInvitations, listMemberships,
  getBrand, getBrandByDomain, upsertBrand,
} from "@paneli/db";
import { TenantTree } from "@paneli/core";
import { agentWebManagement, agentEmailManagement } from "@paneli/drivers";
import { createApp } from "./app";
import { actorFromHeaders } from "./context";
import { createAuth } from "./auth";
import { encryptSecret, decryptSecret } from "./crypto";

/** Subconjunto de R2Bucket que usamos (evita depender de @cloudflare/workers-types). */
interface R2BucketLike {
  put(key: string, value: ArrayBuffer | ArrayBufferView, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  get(key: string): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>;
}

export interface Env {
  DATABASE_URL: string;
  BETTER_AUTH_SECRET: string;
  BETTER_AUTH_URL: string;
  /** Clave AES-GCM (base64, 32 bytes) para cifrar secretos en reposo. Opcional. */
  SECRETS_KEY?: string;
  /** Bucket R2 para comprobantes de pago (binding en wrangler.jsonc). Opcional. */
  BLOB?: R2BucketLike;
  /** Email transaccional (Resend). Sin estos, los avisos son no-op. Opcional. */
  RESEND_API_KEY?: string;
  MAIL_FROM?: string;
}

/** Adaptador de MailerPort sobre Resend (HTTP). No-op sin credenciales: el aviso
 *  se activa cuando se configuran RESEND_API_KEY + MAIL_FROM como secrets. */
async function sendMail(env: Env, msg: { to: string; subject: string; html: string }): Promise<void> {
  if (!env.RESEND_API_KEY || !env.MAIL_FROM) return;
  try {
    await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ from: env.MAIL_FROM, to: msg.to, subject: msg.subject, html: msg.html }),
    });
  } catch {
    /* no bloquear la revisión por un fallo de email */
  }
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const db = createNeonDb(env.DATABASE_URL);
    const key = env.SECRETS_KEY;
    // Repo que descifra el token de agente al leer recursos con Nodo asignado.
    const baseRepo = subscriptionsRepo(db);
    const repo = {
      ...baseRepo,
      getWebResource: async (id: string, ids: string[]) => {
        const a = await baseRepo.getWebResource(id, ids);
        if (a?.agent?.agentToken) a.agent.agentToken = await decryptSecret(a.agent.agentToken, key);
        return a;
      },
      getEmailResource: async (id: string, ids: string[]) => {
        const a = await baseRepo.getEmailResource(id, ids);
        if (a?.agent?.agentToken) a.agent.agentToken = await decryptSecret(a.agent.agentToken, key);
        return a;
      },
    };
    const auth = createAuth(db, {
      secret: env.BETTER_AUTH_SECRET,
      baseURL: env.BETTER_AUTH_URL,
      onUserCreated: (userId, email) => bootstrapMembership(db, userId, email),
    });

    const app = createApp({
      version: "0.1.0",
      brandName: "Paneli",
      getActor: (r) => actorFromHeaders(r.headers),
      getTree: async () => new TenantTree(await listTenants(db)),
      repo,
      // Sin Nodo real → ManagementDriver respaldado en la BD (persistente entre
      // isolates); con Nodo → agente real.
      resolveManager: (account) => (account.agent ? agentWebManagement() : dbWebManagement(db)),
      ensureSampleWebAccount: (tenantId, userId) => ensureSampleWebAccount(db, tenantId, userId),
      siteQuota: (resourceId, externalRef) => siteQuota(db, resourceId, externalRef),
      itemQuota: (resourceId, externalRef, serviceType, kind, dimension) =>
        itemQuota(db, resourceId, externalRef, serviceType, kind, dimension),
      resolveEmailManager: (account) => (account.agent ? agentEmailManagement() : dbEmailManagement(db)),
      ensureSampleEmailAccount: (tenantId, userId) => ensureSampleEmailAccount(db, tenantId, userId),
      // Dominios: el registro real necesita un registrador → de momento solo db:domain.
      resolveDomainManager: () => dbDomainManagement(db),
      registerDomain: (tenantId, userId, domain) => registerDomain(db, tenantId, userId, domain),
      // VPS: el aprovisionamiento real necesita un ComputeProvider → de momento db:vps.
      resolveVpsManager: () => dbVpsManagement(db),
      ensureSampleVps: (tenantId, userId) => ensureSampleVps(db, tenantId, userId),
      // Object Storage: el backend real (R2/S3/MinIO) se atacha luego → de momento db.
      resolveObjectStorageManager: () => dbObjectStorage(db, { encrypt: (s) => encryptSecret(s, key) }),
      ensureSampleObjectStorage: (tenantId, userId) => ensureSampleObjectStorage(db, tenantId, userId),
      // Infraestructura (owner/reseller): registrar Nodos y atacharlos a recursos.
      listNodes: (tenantIds) => listNodes(db, tenantIds),
      createNode: async (input) => createNode(db, { ...input, agentToken: await encryptSecret(input.agentToken, key) }),
      deleteNode: (nodeId, tenantIds) => deleteNode(db, nodeId, tenantIds),
      attachNode: (resourceId, nodeId, tenantIds) => attachNode(db, resourceId, nodeId, tenantIds),
      pingNode: async (nodeId, tenantIds) => {
        const n = await getNode(db, nodeId, tenantIds);
        if (!n?.agentUrl) return "unknown";
        const token = await decryptSecret(n.agentToken ?? "", key);
        let status = "offline";
        try {
          const res = await fetch(`${n.agentUrl}/health`, token ? { headers: { "X-Agent-Token": token } } : {});
          status = res.ok ? "online" : "offline";
        } catch {
          status = "offline";
        }
        await setNodeStatus(db, nodeId, status);
        return status;
      },
      // Comercial: planes, alta (manual) y facturas.
      listPlans: (tenantIds) => listPlans(db, tenantIds),
      createPlan: (input) => createPlan(db, input),
      subscribePlan: (input) => subscribeManual(db, input),
      listInvoices: (tenantIds, customerId) => listInvoices(db, tenantIds, customerId),
      payInvoice: (invoiceId, tenantIds) => payInvoiceManual(db, invoiceId, tenantIds),
      // Transferencia con comprobante (D-015): archivo en R2 (BLOB), revisión manual.
      uploadProof: async (input) => {
        const blob = env.BLOB;
        if (!blob) return false;
        const fileKey = `proofs/${input.invoiceId}/${crypto.randomUUID()}`;
        await blob.put(fileKey, input.bytes, { httpMetadata: { contentType: input.mime } });
        const id = await submitPaymentProof(db, {
          invoiceId: input.invoiceId, tenantIds: input.tenantIds, fileKey,
          mime: input.mime, sizeBytes: input.sizeBytes, ...(input.note ? { note: input.note } : {}),
        });
        return !!id;
      },
      pendingProofInvoiceIds: (tenantIds) => pendingProofInvoiceIds(db, tenantIds),
      listPendingProofs: (tenantIds) => listPendingProofs(db, tenantIds),
      getProofFile: async (proofId, tenantIds) => {
        const blob = env.BLOB;
        if (!blob) return null;
        const ref = await getProofFileRef(db, proofId, tenantIds);
        if (!ref) return null;
        const obj = await blob.get(ref.fileKey);
        if (!obj) return null;
        return { bytes: new Uint8Array(await obj.arrayBuffer()), mime: ref.mime };
      },
      reviewProof: (proofId, tenantIds, decision, reviewerId) =>
        reviewPaymentProof(db, proofId, tenantIds, decision, reviewerId),
      // Aviso del resultado al cliente (email vía Resend; no-op sin credenciales).
      notifyProofResult: async ({ proofId, tenantIds, decision }) => {
        const info = await proofNotifyInfo(db, proofId, tenantIds);
        if (!info) return;
        const ok = decision === "approve";
        await sendMail(env, {
          to: info.email,
          subject: ok ? "Pago confirmado ✅" : "Comprobante de pago rechazado",
          html: ok
            ? `<p>Confirmamos tu pago de <b>${info.amount} ${info.currency}</b>. Tu servicio ya está activo. ¡Gracias!</p>`
            : `<p>No pudimos validar tu comprobante de <b>${info.amount} ${info.currency}</b>. Súbelo de nuevo desde tu panel de facturas.</p>`,
        });
      },
      // Datos bancarios por tenant (a qué cuenta transferir).
      getPaymentInstructions: (tenantId) => getPaymentInstructions(db, tenantId),
      upsertPaymentInstructions: (tenantId, body) => upsertPaymentInstructions(db, tenantId, body),
      rejectedProofInvoiceIds: (tenantIds) => rejectedProofInvoiceIds(db, tenantIds),
      // Equipo: invitaciones de clientes y resellers.
      listMemberships: (tenantIds) => listMemberships(db, tenantIds),
      listInvitations: (tenantIds) => listInvitations(db, tenantIds),
      inviteCustomer: (sellerTenantId, email) => createInvitation(db, { tenantId: sellerTenantId, role: "customer", email }),
      inviteReseller: (parentTenantId, name, email) => createResellerInvitation(db, { parentTenantId, name, email }),
      // White-label: marca por tenant + por dominio (D-014).
      resolveBrand: (tenantId) => getBrand(db, tenantId),
      resolveBrandByDomain: (host) => getBrandByDomain(db, host),
      upsertBrand: (input) => upsertBrand(db, input),
      seedDemo: () => seedDemo(db),
      getSessionActor: async (r) => {
        const s = await auth.api.getSession({ headers: r.headers });
        if (!s) return null;
        const m = await membershipForUser(db, s.user.id);
        return m ? { userId: s.user.id, tenantId: m.tenantId, role: m.role } : null;
      },
    });

    // Montar better-auth (sign-up/sign-in/get-session/sign-out…).
    app.on(["GET", "POST"], "/api/auth/*", (c) => auth.handler(c.req.raw));

    return app.fetch(req);
  },
};
