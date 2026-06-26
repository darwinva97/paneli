/**
 * Catálogo de precios de proveedores VPS + planificador de capacidad.
 *
 * Dos partes PURAS (sin infra): (1) un catálogo de referencia de planes VPS de los
 * principales proveedores, y (2) un modelo determinista que estima cuántos
 * "clientes/sitios" entran en un plan y el **costo por cliente**.
 *
 * ⚠️ PRECIOS DE REFERENCIA, aprox. a `CATALOG_AS_OF`. Cambian y varían por región/
 * impuestos/promos — confírmalos antes de comprar. La capacidad depende de los
 * SUPUESTOS (`CapacityAssumptions`), ajustables por el usuario.
 */

export interface ProviderPlan {
  provider: string;
  plan: string;
  vcpu: number;
  ramMb: number;
  diskGb: number;
  priceMonthly: number;
  currency: string; // "EUR" | "USD"
  traffic?: string; // "20 TB", "ilimitado"…
  note?: string; // "ARM", "NVMe", "promo (renueva más caro)"…
}

/** Mes de referencia de los precios del catálogo. */
export const CATALOG_AS_OF = "2026-06";

/**
 * Catálogo de referencia (precios mensuales aprox. junio 2026). Fuentes: páginas
 * oficiales de cada proveedor. El admin debería confirmarlos para su región.
 */
export const PROVIDER_CATALOG: ProviderPlan[] = [
  // Hetzner Cloud (x86 compartido, incluye 20 TB de tráfico).
  { provider: "Hetzner", plan: "CX22", vcpu: 2, ramMb: 4096, diskGb: 40, priceMonthly: 3.79, currency: "EUR", traffic: "20 TB" },
  { provider: "Hetzner", plan: "CX32", vcpu: 4, ramMb: 8192, diskGb: 80, priceMonthly: 6.8, currency: "EUR", traffic: "20 TB" },
  { provider: "Hetzner", plan: "CX42", vcpu: 8, ramMb: 16384, diskGb: 160, priceMonthly: 16.4, currency: "EUR", traffic: "20 TB" },
  { provider: "Hetzner", plan: "CAX11 (ARM)", vcpu: 2, ramMb: 4096, diskGb: 40, priceMonthly: 3.79, currency: "EUR", traffic: "20 TB", note: "ARM, DE/FI" },
  { provider: "Hetzner", plan: "CAX21 (ARM)", vcpu: 4, ramMb: 8192, diskGb: 80, priceMonthly: 6.49, currency: "EUR", traffic: "20 TB", note: "ARM, DE/FI" },
  // Contabo (tráfico ilimitado, sin setup; precios de la opción NVMe).
  { provider: "Contabo", plan: "VPS 10 NVMe", vcpu: 4, ramMb: 8192, diskGb: 75, priceMonthly: 4.4, currency: "EUR", traffic: "ilimitado", note: "NVMe (o 150 GB SSD)" },
  { provider: "Contabo", plan: "VPS 20 NVMe", vcpu: 6, ramMb: 12288, diskGb: 100, priceMonthly: 6.0, currency: "EUR", traffic: "ilimitado", note: "NVMe (o 200 GB SSD)" },
  { provider: "Contabo", plan: "VPS 30 NVMe", vcpu: 8, ramMb: 24576, diskGb: 200, priceMonthly: 11.2, currency: "EUR", traffic: "ilimitado", note: "NVMe (o 400 GB SSD)" },
  { provider: "Contabo", plan: "VPS 40 NVMe", vcpu: 12, ramMb: 49152, diskGb: 250, priceMonthly: 20.0, currency: "EUR", traffic: "ilimitado", note: "NVMe (o 500 GB SSD)" },
  // DigitalOcean (Basic droplets).
  { provider: "DigitalOcean", plan: "Basic 1GB", vcpu: 1, ramMb: 1024, diskGb: 25, priceMonthly: 6, currency: "USD", traffic: "1 TB" },
  { provider: "DigitalOcean", plan: "Basic 2GB", vcpu: 1, ramMb: 2048, diskGb: 50, priceMonthly: 12, currency: "USD", traffic: "2 TB" },
  { provider: "DigitalOcean", plan: "Basic 2vCPU/4GB", vcpu: 2, ramMb: 4096, diskGb: 80, priceMonthly: 24, currency: "USD", traffic: "4 TB" },
  { provider: "DigitalOcean", plan: "Basic 4vCPU/8GB", vcpu: 4, ramMb: 8192, diskGb: 160, priceMonthly: 48, currency: "USD", traffic: "5 TB" },
  // Vultr (Cloud Compute).
  { provider: "Vultr", plan: "1GB", vcpu: 1, ramMb: 1024, diskGb: 25, priceMonthly: 5, currency: "USD", traffic: "1 TB" },
  { provider: "Vultr", plan: "2GB", vcpu: 1, ramMb: 2048, diskGb: 55, priceMonthly: 10, currency: "USD", traffic: "2 TB" },
  { provider: "Vultr", plan: "4GB", vcpu: 2, ramMb: 4096, diskGb: 80, priceMonthly: 20, currency: "USD", traffic: "3 TB" },
  { provider: "Vultr", plan: "8GB", vcpu: 4, ramMb: 8192, diskGb: 160, priceMonthly: 40, currency: "USD", traffic: "4 TB" },
  // Akamai (Linode) — Shared.
  { provider: "Akamai (Linode)", plan: "Nanode 1GB", vcpu: 1, ramMb: 1024, diskGb: 25, priceMonthly: 5, currency: "USD", traffic: "1 TB" },
  { provider: "Akamai (Linode)", plan: "2GB", vcpu: 1, ramMb: 2048, diskGb: 50, priceMonthly: 12, currency: "USD", traffic: "2 TB" },
  { provider: "Akamai (Linode)", plan: "4GB", vcpu: 2, ramMb: 4096, diskGb: 80, priceMonthly: 24, currency: "USD", traffic: "4 TB" },
  { provider: "Akamai (Linode)", plan: "8GB", vcpu: 4, ramMb: 8192, diskGb: 160, priceMonthly: 48, currency: "USD", traffic: "5 TB" },
  // OVHcloud (VPS — precios aprox.).
  { provider: "OVHcloud", plan: "VPS-2", vcpu: 2, ramMb: 2048, diskGb: 40, priceMonthly: 6, currency: "USD", note: "aprox." },
  { provider: "OVHcloud", plan: "VPS-4", vcpu: 4, ramMb: 4096, diskGb: 80, priceMonthly: 11, currency: "USD", note: "aprox." },
  { provider: "OVHcloud", plan: "VPS-8", vcpu: 8, ramMb: 8192, diskGb: 160, priceMonthly: 23, currency: "USD", note: "aprox." },
  // Hostinger VPS (KVM, NVMe — precio PROMO; renueva más caro).
  { provider: "Hostinger", plan: "KVM 1", vcpu: 1, ramMb: 4096, diskGb: 50, priceMonthly: 6, currency: "USD", note: "promo (renueva más caro)" },
  { provider: "Hostinger", plan: "KVM 2", vcpu: 2, ramMb: 8192, diskGb: 100, priceMonthly: 8, currency: "USD", note: "promo (renueva más caro)" },
  { provider: "Hostinger", plan: "KVM 4", vcpu: 4, ramMb: 16384, diskGb: 200, priceMonthly: 15, currency: "USD", note: "promo (renueva más caro)" },
];

/** Recursos que consume UN cliente/sitio de cada tipo (supuesto promedio). */
export interface WorkloadProfile {
  key: string;
  label: string;
  ramMb: number;
  diskGb: number;
  cpuWeight: number; // 1 = sitio típico; <1 ligero; >1 pesado
}

/** Perfiles por defecto (editables conceptualmente; el usuario afina los supuestos). */
export const DEFAULT_PROFILES: WorkloadProfile[] = [
  { key: "wordpress", label: "WordPress", ramMb: 512, diskGb: 2, cpuWeight: 1 },
  { key: "woocommerce", label: "WooCommerce", ramMb: 1024, diskGb: 4, cpuWeight: 1.6 },
  { key: "laravel", label: "Laravel", ramMb: 768, diskGb: 3, cpuWeight: 1.2 },
  { key: "static", label: "Estático", ramMb: 64, diskGb: 0.5, cpuWeight: 0.15 },
  { key: "disk10", label: "Cliente 10 GB", ramMb: 256, diskGb: 10, cpuWeight: 0.3 },
];

export interface CapacityAssumptions {
  /** Overhead reservado para el SO + panel/agente (no se reparte). */
  ramReserveMb: number;
  diskReserveGb: number;
  /** Densidad de CPU: nº de clientes de peso 1 que aguanta un vCPU (oversubscription). */
  clientsPerVcpu: number;
}

export const DEFAULT_ASSUMPTIONS: CapacityAssumptions = {
  ramReserveMb: 1024,
  diskReserveGb: 10,
  clientsPerVcpu: 8,
};

export type Bottleneck = "ram" | "disk" | "cpu";

export interface CapacityResult {
  clients: number;
  bottleneck: Bottleneck;
}

/** Estima cuántos clientes de un perfil entran en un plan, dado los supuestos. */
export function estimateCapacity(plan: ProviderPlan, profile: WorkloadProfile, a: CapacityAssumptions): CapacityResult {
  const usableRam = Math.max(0, plan.ramMb - a.ramReserveMb);
  const usableDisk = Math.max(0, plan.diskGb - a.diskReserveGb);
  const byRam = Math.floor(usableRam / profile.ramMb);
  const byDisk = Math.floor(usableDisk / profile.diskGb);
  const byCpu = Math.floor((plan.vcpu * a.clientsPerVcpu) / profile.cpuWeight);
  const m = Math.min(byRam, byDisk, byCpu);
  const clients = Math.max(0, m);
  const bottleneck: Bottleneck = m === byCpu ? "cpu" : m === byRam ? "ram" : "disk";
  return { clients, bottleneck };
}

/** Costo mensual por cliente (precio del plan / clientes). Si no entra ninguno,
 *  devuelve el precio del plan (costo de 1 "intento"). Redondeado a 2 decimales. */
export function pricePerClient(plan: ProviderPlan, clients: number): number {
  const per = clients > 0 ? plan.priceMonthly / clients : plan.priceMonthly;
  return Math.round(per * 100) / 100;
}

/** Clampa supuestos parciales (entrada de usuario) a rangos sanos. */
export function normalizeAssumptions(p: Partial<CapacityAssumptions>): CapacityAssumptions {
  const clamp = (v: unknown, lo: number, hi: number, d: number): number => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
  };
  return {
    ramReserveMb: clamp(p.ramReserveMb, 0, 16384, DEFAULT_ASSUMPTIONS.ramReserveMb),
    diskReserveGb: clamp(p.diskReserveGb, 0, 500, DEFAULT_ASSUMPTIONS.diskReserveGb),
    clientsPerVcpu: clamp(p.clientsPerVcpu, 1, 50, DEFAULT_ASSUMPTIONS.clientsPerVcpu),
  };
}

export interface CapacityRow {
  plan: ProviderPlan;
  perProfile: { key: string; label: string; clients: number; bottleneck: Bottleneck }[];
  /** Costo por cliente del perfil primario (por defecto WordPress). */
  costPerClient: number;
  primaryKey: string;
}

/** Tabla completa: por cada plan del catálogo, clientes por perfil + costo/cliente. */
export function buildCapacityTable(
  a: CapacityAssumptions,
  primaryKey = "wordpress",
  catalog: ProviderPlan[] = PROVIDER_CATALOG,
  profiles: WorkloadProfile[] = DEFAULT_PROFILES,
): CapacityRow[] {
  return catalog.map((plan) => {
    const perProfile = profiles.map((pr) => {
      const r = estimateCapacity(plan, pr, a);
      return { key: pr.key, label: pr.label, clients: r.clients, bottleneck: r.bottleneck };
    });
    const prim = perProfile.find((x) => x.key === primaryKey) ?? perProfile[0]!;
    return { plan, perProfile, costPerClient: pricePerClient(plan, prim.clients), primaryKey: prim.key };
  });
}
