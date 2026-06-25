import { describe, it, expect } from "vitest";
import { EMAIL_SUBMODULES, emailCapabilities, type EmailManager, type MailboxOps } from "./email";

const fakeMailboxes: MailboxOps = {
  list: async () => [],
  create: async (_c, _r, i) => ({ address: i.address, quotaMb: i.quotaMb ?? 1024 }),
  delete: async () => {},
};

describe("email — capacidades y submódulos", () => {
  it("EMAIL_SUBMODULES: todos los submódulos del módulo Emails están listos", () => {
    const ready = (k: string) => EMAIL_SUBMODULES.find((s) => s.key === k)?.ready;
    for (const k of ["mailboxes", "forwarders", "aliases", "catchall", "records"]) expect(ready(k)).toBe(true);
  });

  it("emailCapabilities refleja solo lo implementado", () => {
    const m: EmailManager = { id: "agent:email", serviceType: "email", mailboxes: fakeMailboxes };
    expect(emailCapabilities(m)).toEqual(["mailboxes"]);
    expect(emailCapabilities({ id: "x", serviceType: "email" })).toEqual([]);
  });
});
