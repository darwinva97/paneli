/**
 * Placement / Scheduler: decide DÓNDE va un Recurso (docs/02).
 * Lógica pura: recibe la petición + los nodes candidatos (ya leídos/filtrados por
 * tenant) y devuelve la decisión. Las llamadas reales (crear en node/provider o
 * autoescalar) las hace el control plane según el resultado.
 */

import { driverMode, getServiceType, type ServiceTypeKey } from "./service-types";

export interface NodeCandidate {
  id: string;
  region: string;
  capabilities: string[];
  freeDiskMb: number;
  freeRamMb: number;
}

export interface PlacementRequest {
  serviceType: ServiceTypeKey;
  driver: string; // agent:web | managed:r2 | provider:vps
  preferredRegion?: string;
  needs?: { diskMb?: number; ramMb?: number };
}

export type PlacementResult =
  | { kind: "managed"; driver: string } // provisiona por API, sin node
  | { kind: "dedicated"; driver: string } // crea un VPS dedicado
  | { kind: "node"; nodeId: string } // coloca en un node existente del pool
  | { kind: "needs-autoscale"; region?: string; reason: string }; // crear node de pool y reintentar

export function placeResource(req: PlacementRequest, candidates: NodeCandidate[]): PlacementResult {
  const mode = driverMode(req.driver);
  if (mode === "managed") return { kind: "managed", driver: req.driver };
  if (mode === "provider") return { kind: "dedicated", driver: req.driver };

  // mode "agent" → pool compartido
  const capability = getServiceType(req.serviceType).requiresCapability ?? req.serviceType;
  const region = req.preferredRegion;
  const autoscale = (reason: string): PlacementResult =>
    region ? { kind: "needs-autoscale", region, reason } : { kind: "needs-autoscale", reason };

  const withCap = candidates.filter((n) => n.capabilities.includes(capability));
  if (withCap.length === 0) return autoscale("ningún node ofrece la capability");

  const needDisk = req.needs?.diskMb ?? 0;
  const needRam = req.needs?.ramMb ?? 0;
  const fits = withCap.filter((n) => n.freeDiskMb >= needDisk && n.freeRamMb >= needRam);
  if (fits.length === 0) return autoscale("sin capacidad libre en el pool");

  // Preferir la región del cliente (latencia); si no hay, caer a otra región
  // (colocar instantáneo es mejor que esperar un autoescalado).
  const inRegion = region ? fits.filter((n) => n.region === region) : [];
  const pool = inRegion.length > 0 ? inRegion : fits;

  // Balanceo: el node con más disco libre.
  const best = pool.reduce((a, b) => (b.freeDiskMb > a.freeDiskMb ? b : a));
  return { kind: "node", nodeId: best.id };
}
