/**
 * Orquestación de provisioning (pura): compone el planificador (qué crear) con el
 * scheduler (dónde) en un PLAN accionable. El control plane ejecuta cada item
 * llamando al driver según `placement` (node / managed / dedicated / autoescalar).
 */
import { planResources, type ProvisionItem } from "./provisioning";
import { placeResource, type NodeCandidate, type PlacementRequest, type PlacementResult } from "./placement";
import type { EffectiveEntitlements } from "./entitlements";
import type { ServiceTypeKey } from "./service-types";

export interface PlacedProvisionItem extends ProvisionItem {
  placement: PlacementResult;
}

export interface ProvisioningOptions {
  preferredRegion?: string;
  /** Recursos requeridos por tipo de servicio (para el filtro de capacidad). */
  needs?: Partial<Record<ServiceTypeKey, { diskMb?: number; ramMb?: number }>>;
}

export function planProvisioning(
  entitlements: EffectiveEntitlements,
  candidates: NodeCandidate[],
  opts: ProvisioningOptions = {},
): PlacedProvisionItem[] {
  return planResources(entitlements).map((item) => {
    const req: PlacementRequest = { serviceType: item.serviceType, driver: item.driver };
    if (opts.preferredRegion) req.preferredRegion = opts.preferredRegion;
    const needs = opts.needs?.[item.serviceType];
    if (needs) req.needs = needs;
    return { ...item, placement: placeResource(req, candidates) };
  });
}
