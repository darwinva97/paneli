/**
 * Ejecutor del plan de provisioning: por cada item, despacha según su `placement`
 * (node / managed / dedicated / needs-autoscale) a un handler inyectado. Aísla
 * fallos por item (un error no detiene los demás). Los handlers reales (llamar al
 * agente, a un managed provider, autoescalar) los inyecta el control plane —
 * el core no conoce la infra.
 */
import type { ServiceTypeKey } from "./service-types";
import type { PlacedProvisionItem } from "./orchestration";

export interface ProvisionedResource {
  serviceType: ServiceTypeKey;
  driver: string;
  status: "active" | "error";
  externalRef?: string;
  nodeId?: string;
  error?: string;
}

export interface ExecutorHandlers {
  onNode(item: PlacedProvisionItem, nodeId: string): Promise<{ externalRef: string }>;
  onManaged(item: PlacedProvisionItem): Promise<{ externalRef: string }>;
  onDedicated(item: PlacedProvisionItem): Promise<{ externalRef: string; nodeId: string }>;
  onAutoscale(item: PlacedProvisionItem, region?: string): Promise<{ externalRef: string; nodeId: string }>;
}

export async function executePlan(
  plan: PlacedProvisionItem[],
  h: ExecutorHandlers,
): Promise<ProvisionedResource[]> {
  const out: ProvisionedResource[] = [];
  for (const item of plan) {
    const base = { serviceType: item.serviceType, driver: item.driver };
    try {
      const p = item.placement;
      switch (p.kind) {
        case "node": {
          const r = await h.onNode(item, p.nodeId);
          out.push({ ...base, status: "active", externalRef: r.externalRef, nodeId: p.nodeId });
          break;
        }
        case "managed": {
          const r = await h.onManaged(item);
          out.push({ ...base, status: "active", externalRef: r.externalRef });
          break;
        }
        case "dedicated": {
          const r = await h.onDedicated(item);
          out.push({ ...base, status: "active", externalRef: r.externalRef, nodeId: r.nodeId });
          break;
        }
        case "needs-autoscale": {
          const r = await h.onAutoscale(item, p.region);
          out.push({ ...base, status: "active", externalRef: r.externalRef, nodeId: r.nodeId });
          break;
        }
      }
    } catch (e) {
      out.push({ ...base, status: "error", error: e instanceof Error ? e.message : String(e) });
    }
  }
  return out;
}
