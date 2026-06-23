import { describe, it, expect } from "vitest";
import {
  computeEffectiveEntitlements,
  checkQuota,
  hasService,
  type PlanEntitlement,
  type AddonGrant,
} from "./entitlements";

describe("computeEffectiveEntitlements", () => {
  const plan: PlanEntitlement[] = [
    { serviceType: "web", limits: { sites: 10, diskMb: 20000 } },
    { serviceType: "email", limits: { mailboxes: 25, storageMb: 10000 } },
  ];

  it("devuelve los límites del plan cuando no hay complementos", () => {
    const eff = computeEffectiveEntitlements(plan);
    expect(eff.web).toEqual({ sites: 10, diskMb: 20000 });
    expect(eff.email).toEqual({ mailboxes: 25, storageMb: 10000 });
    expect(eff.db).toBeUndefined();
  });

  it("suma los deltas de los complementos sobre el plan", () => {
    const addons: AddonGrant[] = [
      { serviceType: "email", limitsDelta: { mailboxes: 5 } },
      { serviceType: "web", limitsDelta: { diskMb: 20000 } },
    ];
    const eff = computeEffectiveEntitlements(plan, addons);
    expect(eff.email).toEqual({ mailboxes: 30, storageMb: 10000 });
    expect(eff.web).toEqual({ sites: 10, diskMb: 40000 });
  });

  it("un delta negativo nunca baja de 0", () => {
    const eff = computeEffectiveEntitlements(
      [{ serviceType: "web", limits: { sites: 3 } }],
      [{ serviceType: "web", limitsDelta: { sites: -10 } }],
    );
    expect(eff.web).toEqual({ sites: 0 });
  });

  it("fusiona entitlements duplicados del mismo tipo de servicio", () => {
    const eff = computeEffectiveEntitlements([
      { serviceType: "db", limits: { databases: 2 } },
      { serviceType: "db", limits: { databases: 3, storageMb: 1000 } },
    ]);
    expect(eff.db).toEqual({ databases: 5, storageMb: 1000 });
  });
});

describe("checkQuota", () => {
  const eff = computeEffectiveEntitlements([
    { serviceType: "web", limits: { sites: 10 } },
  ]);

  it("permite cuando used + amount <= limit", () => {
    expect(checkQuota(eff, "web", "sites", 9, 1)).toMatchObject({ allowed: true, remaining: 1 });
  });

  it("rechaza cuando se excede el límite", () => {
    expect(checkQuota(eff, "web", "sites", 10, 1).allowed).toBe(false);
  });

  it("permite justo en el límite", () => {
    expect(checkQuota(eff, "web", "sites", 0, 10).allowed).toBe(true);
  });

  it("dimensión/servicio ausente => límite 0, no permitido", () => {
    expect(checkQuota(eff, "email", "mailboxes", 0, 1)).toMatchObject({ allowed: false, limit: 0 });
  });
});

describe("hasService", () => {
  const eff = computeEffectiveEntitlements([{ serviceType: "web", limits: { sites: 1 } }]);
  it("true si el plan incluye el servicio", () => {
    expect(hasService(eff, "web")).toBe(true);
  });
  it("false si no lo incluye", () => {
    expect(hasService(eff, "db")).toBe(false);
  });
});
