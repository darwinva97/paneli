import { describe, it, expect } from "vitest";
import { TenantTree } from "@paneli/core";
import { createApp, type Repo } from "./app";

const tree = new TenantTree([{ id: "owner", parentId: null }]);
const repo: Repo = { async listSubscriptions() { return []; } };

type Calls = {
  upload?: { invoiceId: string; mime: string; sizeBytes: number; note?: string };
  review?: { id: string; decision: "approve" | "reject"; reviewer?: string };
  notify?: { proofId: string; decision: "approve" | "reject" };
  instructions?: { tenantId: string; body: string };
};

function makeApp(role = "customer") {
  const calls: Calls = {};
  const app = createApp({
    version: "test",
    getTree: async () => tree,
    getActor: () => ({ userId: "u1", tenantId: "owner", role }),
    getSessionActor: async () => ({ userId: "u1", tenantId: "owner", role }),
    repo,
    listInvoices: async () => [{ id: "i1", amount: 49, currency: "PEN", status: "open", subscriptionId: "s1" }],
    pendingProofInvoiceIds: async () => [],
    listPendingProofs: async () => [
      { id: "pr1", invoiceId: "i1", amount: 49, currency: "PEN", mime: "image/png", note: "op 123", createdAt: "2026-01-01T00:00:00Z" },
    ],
    uploadProof: async (input) => {
      calls.upload = { invoiceId: input.invoiceId, mime: input.mime, sizeBytes: input.sizeBytes, ...(input.note ? { note: input.note } : {}) };
      return true;
    },
    getProofFile: async () => ({ bytes: new Uint8Array([1, 2, 3, 4]), mime: "image/png" }),
    reviewProof: async (id, _ids, decision, reviewer) => {
      calls.review = { id, decision, ...(reviewer ? { reviewer } : {}) };
      return true;
    },
    notifyProofResult: async ({ proofId, decision }) => {
      calls.notify = { proofId, decision };
    },
    rejectedProofInvoiceIds: async () => [],
    getPaymentInstructions: async () => "BCP 123-456 · Titular: Mi SAC",
    upsertPaymentInstructions: async (tenantId, body) => {
      calls.instructions = { tenantId, body };
    },
  });
  return { app, calls };
}

const form = (body: string) => ({
  method: "POST",
  headers: { "content-type": "application/x-www-form-urlencoded" },
  body,
});

describe("control-plane / comprobantes de transferencia (rutas, D-015)", () => {
  it("el cliente sube un comprobante (multipart) → uploadProof con mime y nota", async () => {
    const { app, calls } = makeApp("customer");
    const fd = new FormData();
    fd.append("file", new File([new Uint8Array([1, 2, 3])], "comprobante.png", { type: "image/png" }));
    fd.append("note", "op 123");
    const res = await app.request("/panel/invoices/i1/proof", { method: "POST", body: fd });
    expect(res.status).toBe(302);
    expect(calls.upload).toEqual({ invoiceId: "i1", mime: "image/png", sizeBytes: 3, note: "op 123" });
  });

  it("rechaza tipos no permitidos (no llama a uploadProof)", async () => {
    const { app, calls } = makeApp("customer");
    const fd = new FormData();
    fd.append("file", new File([new Uint8Array([1])], "malo.exe", { type: "application/x-msdownload" }));
    await app.request("/panel/invoices/i1/proof", { method: "POST", body: fd });
    expect(calls.upload).toBeUndefined();
  });

  it("sirve el archivo del comprobante con su content-type", async () => {
    const res = await makeApp().app.request("/panel/proofs/pr1/file");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(new Uint8Array(await res.arrayBuffer()).length).toBe(4);
  });

  it("aprobar (admin) llama a reviewProof('approve') con el revisor", async () => {
    const { app, calls } = makeApp("owner_admin");
    const res = await app.request("/panel/proofs/pr1/approve", form(""));
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/panel/invoices");
    expect(calls.review).toEqual({ id: "pr1", decision: "approve", reviewer: "u1" });
  });

  it("rechazar (admin) llama a reviewProof('reject')", async () => {
    const { app, calls } = makeApp("owner_admin");
    await app.request("/panel/proofs/pr1/reject", form(""));
    expect(calls.review?.decision).toBe("reject");
  });

  it("un cliente NO puede aprobar (redirige a /panel y no revisa)", async () => {
    const { app, calls } = makeApp("customer");
    const res = await app.request("/panel/proofs/pr1/approve", form(""));
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/panel");
    expect(calls.review).toBeUndefined();
  });

  it("la cola de revisión solo aparece para admin", async () => {
    const adminHtml = await (await makeApp("owner_admin").app.request("/panel/invoices")).text();
    expect(adminHtml).toContain("Comprobantes por revisar");
    const custHtml = await (await makeApp("customer").app.request("/panel/invoices")).text();
    expect(custHtml).not.toContain("Comprobantes por revisar");
  });

  it("aprobar avisa al cliente del resultado (notifyProofResult)", async () => {
    const { app, calls } = makeApp("owner_admin");
    await app.request("/panel/proofs/pr1/approve", form(""));
    expect(calls.notify).toEqual({ proofId: "pr1", decision: "approve" });
  });

  it("admin guarda datos bancarios; un cliente no puede", async () => {
    const { app, calls } = makeApp("owner_admin");
    const res = await app.request("/panel/invoices/instructions", form("body=BCP+999"));
    expect(res.status).toBe(302);
    expect(calls.instructions).toEqual({ tenantId: "owner", body: "BCP 999" });

    const cust = makeApp("customer");
    const r2 = await cust.app.request("/panel/invoices/instructions", form("body=hack"));
    expect(r2.headers.get("location")).toBe("/panel");
    expect(cust.calls.instructions).toBeUndefined();
  });

  it("el cliente ve los datos bancarios en la página de facturas", async () => {
    const html = await (await makeApp("customer").app.request("/panel/invoices")).text();
    expect(html).toContain("Datos para la transferencia");
    expect(html).toContain("BCP 123-456");
  });
});
