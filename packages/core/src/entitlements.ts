/**
 * Cómputo de entitlements: el "eje CUÁNTO" del modelo (docs/01, docs/03).
 *
 * límites_efectivos[serviceType] = límites_del_plan + Σ deltas_de_complementos
 *
 * Es lógica pura (sin DB): recibe las filas ya leídas y devuelve los límites.
 */

import type { ServiceTypeKey } from "./service-types.js";

/** Mapa dimensión → valor, p.ej. { sites: 10, diskMb: 20000 }. */
export type Limits = Record<string, number>;

export interface PlanEntitlement {
  serviceType: ServiceTypeKey;
  limits: Limits;
}

export interface AddonGrant {
  serviceType: ServiceTypeKey;
  /** Se suma a los límites (puede ser negativo para downgrades). */
  limitsDelta: Limits;
}

export type EffectiveEntitlements = Partial<Record<ServiceTypeKey, Limits>>;

/** Suma b sobre a (no muta), nunca por debajo de 0. */
function addLimits(a: Limits, b: Limits): Limits {
  const out: Limits = { ...a };
  for (const [k, v] of Object.entries(b)) {
    out[k] = Math.max(0, (out[k] ?? 0) + v);
  }
  return out;
}

/** Materializa los límites efectivos de una suscripción (plan + complementos). */
export function computeEffectiveEntitlements(
  plan: PlanEntitlement[],
  addons: AddonGrant[] = [],
): EffectiveEntitlements {
  const out: EffectiveEntitlements = {};
  for (const e of plan) {
    out[e.serviceType] = addLimits(out[e.serviceType] ?? {}, e.limits);
  }
  for (const a of addons) {
    out[a.serviceType] = addLimits(out[a.serviceType] ?? {}, a.limitsDelta);
  }
  return out;
}

export interface QuotaCheck {
  allowed: boolean;
  limit: number;
  used: number;
  remaining: number;
}

/**
 * ¿Puede crear/usar `amount` más de la dimensión `dimension` del `serviceType`?
 * `used` viene de las métricas/recuento de Resources.
 */
export function checkQuota(
  entitlements: EffectiveEntitlements,
  serviceType: ServiceTypeKey,
  dimension: string,
  used: number,
  amount = 1,
): QuotaCheck {
  const limit = entitlements[serviceType]?.[dimension] ?? 0;
  const remaining = limit - used;
  return { allowed: used + amount <= limit, limit, used, remaining };
}

/** ¿La suscripción incluye este tipo de servicio? */
export function hasService(entitlements: EffectiveEntitlements, serviceType: ServiceTypeKey): boolean {
  return entitlements[serviceType] !== undefined;
}
