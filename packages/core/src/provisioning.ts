/**
 * Planificador de provisioning: del "qué compró" (entitlements) al "qué crear".
 * Pura: por cada Tipo de Servicio incluido en la suscripción, un item con su
 * driver default y su modo. El orquestador luego corre cada item por el scheduler
 * (placement) y el driver correspondiente.
 *
 * Nota: provisiona la CAPACIDAD por servicio (la cuenta web, el dominio de correo,
 * el allowance de BD/storage). Los recursos por unidad (sitios, buzones, buckets)
 * los crea el cliente bajo demanda dentro de su cuota.
 */
import { SERVICE_TYPES, driverMode, type ServiceTypeKey, type ExecutionMode } from "./service-types";
import type { EffectiveEntitlements } from "./entitlements";

export interface ProvisionItem {
  serviceType: ServiceTypeKey;
  driver: string;
  mode: ExecutionMode | "provider";
}

export function planResources(entitlements: EffectiveEntitlements): ProvisionItem[] {
  const items: ProvisionItem[] = [];
  for (const key of Object.keys(entitlements) as ServiceTypeKey[]) {
    const driver = SERVICE_TYPES[key].drivers[0];
    if (!driver) continue;
    items.push({ serviceType: key, driver, mode: driverMode(driver) });
  }
  return items.sort((a, b) => a.serviceType.localeCompare(b.serviceType));
}
