/**
 * Máquina de estados de la Suscripción (docs/01 ciclo de vida, docs/03 billing).
 * Pura: dado el estado y un evento, devuelve el estado siguiente y el EFECTO sobre
 * los Recursos de la suscripción (provisionar/suspender/reanudar/liberar). El
 * orquestador del control plane aplica el efecto llamando al scheduler/drivers.
 */

export type SubscriptionStatus =
  | "pending"
  | "trialing"
  | "active"
  | "past_due"
  | "suspended"
  | "cancelled";

export type SubscriptionEvent =
  | "start_trial"
  | "activate" // pago ok (o conversión de trial)
  | "trial_ended_unpaid"
  | "payment_failed"
  | "payment_succeeded"
  | "suspend" // dunning agotado o acción de admin
  | "reactivate"
  | "cancel";

export type ResourceEffect = "provision" | "resume" | "suspend" | "deprovision" | "none";

export interface TransitionResult {
  status: SubscriptionStatus;
  effect: ResourceEffect;
}

export class InvalidTransitionError extends Error {
  constructor(status: SubscriptionStatus, event: SubscriptionEvent) {
    super(`transición inválida: ${status} --${event}-->`);
    this.name = "InvalidTransitionError";
  }
}

const TABLE: Record<SubscriptionStatus, Partial<Record<SubscriptionEvent, TransitionResult>>> = {
  pending: {
    start_trial: { status: "trialing", effect: "provision" },
    activate: { status: "active", effect: "provision" },
    cancel: { status: "cancelled", effect: "deprovision" },
  },
  trialing: {
    activate: { status: "active", effect: "none" },
    trial_ended_unpaid: { status: "past_due", effect: "none" },
    suspend: { status: "suspended", effect: "suspend" },
    cancel: { status: "cancelled", effect: "deprovision" },
  },
  active: {
    payment_failed: { status: "past_due", effect: "none" },
    suspend: { status: "suspended", effect: "suspend" },
    cancel: { status: "cancelled", effect: "deprovision" },
  },
  past_due: {
    payment_succeeded: { status: "active", effect: "none" },
    suspend: { status: "suspended", effect: "suspend" },
    cancel: { status: "cancelled", effect: "deprovision" },
  },
  suspended: {
    reactivate: { status: "active", effect: "resume" },
    cancel: { status: "cancelled", effect: "deprovision" },
  },
  cancelled: {}, // terminal
};

export function transition(status: SubscriptionStatus, event: SubscriptionEvent): TransitionResult {
  const next = TABLE[status][event];
  if (!next) throw new InvalidTransitionError(status, event);
  return next;
}
