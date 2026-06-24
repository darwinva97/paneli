import { describe, it, expect } from "vitest";
import { DOMAIN_SUBMODULES, domainCapabilities, type DomainManager, type ContactOps } from "./domains";

const fakeContacts: ContactOps = {
  list: async () => [],
  create: async (_c, _r, i) => ({ name: i.name, email: i.email, phone: i.phone ?? "" }),
  delete: async () => {},
};

describe("domains — capacidades y submódulos", () => {
  it("DOMAIN_SUBMODULES: Resumen/DNS/Contactos listos; Transferencia pendiente", () => {
    const ready = (k: string) => DOMAIN_SUBMODULES.find((s) => s.key === k)?.ready;
    expect(ready("overview")).toBe(true);
    expect(ready("dns")).toBe(true);
    expect(ready("contacts")).toBe(true);
    expect(ready("transfer")).toBe(false);
  });

  it("domainCapabilities refleja lo implementado", () => {
    const m: DomainManager = { id: "db:domain", serviceType: "domain", contacts: fakeContacts };
    expect(domainCapabilities(m)).toEqual(["contacts"]);
    expect(domainCapabilities({ id: "x", serviceType: "domain" })).toEqual([]);
  });
});
