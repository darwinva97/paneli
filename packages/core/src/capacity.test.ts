import { describe, it, expect } from "vitest";
import {
  estimateCapacity, pricePerClient, normalizeAssumptions, buildCapacityTable,
  DEFAULT_ASSUMPTIONS, DEFAULT_PROFILES, PROVIDER_CATALOG,
  type ProviderPlan, type WorkloadProfile,
} from "./capacity";

const cx22: ProviderPlan = { provider: "Hetzner", plan: "CX22", vcpu: 2, ramMb: 4096, diskGb: 40, priceMonthly: 3.79, currency: "EUR" };
const wp: WorkloadProfile = { key: "wordpress", label: "WordPress", ramMb: 512, diskGb: 2, cpuWeight: 1 };

describe("capacity (modelo determinista)", () => {
  it("estimateCapacity: CX22 + WordPress queda limitado por RAM (6 clientes)", () => {
    // RAM (4096-1024)/512=6 ; disco (40-10)/2=15 ; cpu 2*8/1=16 → min 6 (ram)
    expect(estimateCapacity(cx22, wp, DEFAULT_ASSUMPTIONS)).toEqual({ clients: 6, bottleneck: "ram" });
  });

  it("detecta cuello de botella de disco", () => {
    const bigRamSmallDisk: ProviderPlan = { provider: "X", plan: "y", vcpu: 8, ramMb: 32768, diskGb: 20, priceMonthly: 10, currency: "USD" };
    const disk10: WorkloadProfile = { key: "disk10", label: "10 GB", ramMb: 256, diskGb: 10, cpuWeight: 0.3 };
    expect(estimateCapacity(bigRamSmallDisk, disk10, DEFAULT_ASSUMPTIONS)).toEqual({ clients: 1, bottleneck: "disk" });
  });

  it("detecta cuello de botella de CPU", () => {
    const oneCpu: ProviderPlan = { provider: "X", plan: "y", vcpu: 1, ramMb: 8192, diskGb: 200, priceMonthly: 10, currency: "USD" };
    const heavy: WorkloadProfile = { key: "woo", label: "WooCommerce", ramMb: 1024, diskGb: 4, cpuWeight: 1.6 };
    expect(estimateCapacity(oneCpu, heavy, DEFAULT_ASSUMPTIONS).bottleneck).toBe("cpu");
  });

  it("pricePerClient reparte el precio y redondea; 0 clientes → precio del plan", () => {
    expect(pricePerClient(cx22, 6)).toBe(0.63); // 3.79/6
    expect(pricePerClient(cx22, 0)).toBe(3.79);
  });

  it("normalizeAssumptions clampa valores fuera de rango", () => {
    const a = normalizeAssumptions({ ramReserveMb: -100, diskReserveGb: 9999, clientsPerVcpu: 1000 });
    expect(a.ramReserveMb).toBe(0);
    expect(a.diskReserveGb).toBe(500);
    expect(a.clientsPerVcpu).toBe(50);
    // entrada inválida → defaults
    expect(normalizeAssumptions({ clientsPerVcpu: NaN }).clientsPerVcpu).toBe(DEFAULT_ASSUMPTIONS.clientsPerVcpu);
  });

  it("buildCapacityTable: una fila por plan, un dato por perfil, costo/cliente WP", () => {
    const rows = buildCapacityTable(DEFAULT_ASSUMPTIONS);
    expect(rows).toHaveLength(PROVIDER_CATALOG.length);
    expect(rows[0]!.perProfile).toHaveLength(DEFAULT_PROFILES.length);
    expect(rows[0]!.primaryKey).toBe("wordpress");
    expect(rows.every((r) => r.costPerClient >= 0)).toBe(true);
  });

  it("más RAM = más WordPress: Contabo VPS10 (8GB) supera a Hetzner CX22 (4GB)", () => {
    const rows = buildCapacityTable(DEFAULT_ASSUMPTIONS);
    const wpClients = (provider: string) =>
      rows.find((r) => r.plan.provider === provider)!.perProfile.find((p) => p.key === "wordpress")!.clients;
    expect(wpClients("Contabo")).toBeGreaterThan(wpClients("Hetzner"));
  });
});
