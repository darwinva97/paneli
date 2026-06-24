import { describe, it, expect } from "vitest";
import { EMAIL_SUBMODULES, emailCapabilities, type EmailManager, type MailboxOps } from "./email";

const fakeMailboxes: MailboxOps = {
  list: async () => [],
  create: async (_c, _r, i) => ({ address: i.address, quotaMb: i.quotaMb ?? 1024 }),
  delete: async () => {},
};

describe("email — capacidades y submódulos", () => {
  it("EMAIL_SUBMODULES: Buzones/Reenviadores/Alias listos; Catch-all pendiente", () => {
    const ready = (k: string) => EMAIL_SUBMODULES.find((s) => s.key === k)?.ready;
    expect(ready("mailboxes")).toBe(true);
    expect(ready("forwarders")).toBe(true);
    expect(ready("aliases")).toBe(true);
    expect(ready("catchall")).toBe(false);
  });

  it("emailCapabilities refleja solo lo implementado", () => {
    const m: EmailManager = { id: "agent:email", serviceType: "email", mailboxes: fakeMailboxes };
    expect(emailCapabilities(m)).toEqual(["mailboxes"]);
    expect(emailCapabilities({ id: "x", serviceType: "email" })).toEqual([]);
  });
});
