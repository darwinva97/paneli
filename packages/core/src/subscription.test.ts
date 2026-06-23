import { describe, it, expect } from "vitest";
import { transition, InvalidTransitionError } from "./subscription";

describe("máquina de estados de la suscripción", () => {
  it("pending + activate → active, provisiona", () => {
    expect(transition("pending", "activate")).toEqual({ status: "active", effect: "provision" });
  });

  it("pending + start_trial → trialing, provisiona (el trial también recibe recursos)", () => {
    expect(transition("pending", "start_trial")).toEqual({ status: "trialing", effect: "provision" });
  });

  it("trialing + activate → active, sin efecto (recursos ya existen)", () => {
    expect(transition("trialing", "activate")).toEqual({ status: "active", effect: "none" });
  });

  it("active + payment_failed → past_due, sin efecto (gracia/dunning)", () => {
    expect(transition("active", "payment_failed")).toEqual({ status: "past_due", effect: "none" });
  });

  it("past_due + payment_succeeded → active", () => {
    expect(transition("past_due", "payment_succeeded")).toEqual({ status: "active", effect: "none" });
  });

  it("past_due + suspend → suspended, suspende recursos (dunning agotado)", () => {
    expect(transition("past_due", "suspend")).toEqual({ status: "suspended", effect: "suspend" });
  });

  it("suspended + reactivate → active, reanuda recursos", () => {
    expect(transition("suspended", "reactivate")).toEqual({ status: "active", effect: "resume" });
  });

  it("active + cancel → cancelled, libera recursos", () => {
    expect(transition("active", "cancel")).toEqual({ status: "cancelled", effect: "deprovision" });
  });

  it("cancelled es terminal: cualquier evento es inválido", () => {
    expect(() => transition("cancelled", "activate")).toThrow(InvalidTransitionError);
  });

  it("una transición inválida lanza", () => {
    expect(() => transition("active", "reactivate")).toThrow(InvalidTransitionError);
  });
});
