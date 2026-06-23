import { describe, it, expect } from "vitest";
import { SERVICE_TYPES, getServiceType, driverMode, type ServiceTypeKey } from "./service-types";

describe("SERVICE_TYPES (integridad del catálogo)", () => {
  const entries = Object.entries(SERVICE_TYPES);

  it("la clave del registro coincide con el campo key", () => {
    for (const [k, st] of entries) expect(st.key).toBe(k);
  });

  it("cada tipo tiene al menos un driver y una dimensión de cuota", () => {
    for (const [, st] of entries) {
      expect(st.drivers.length).toBeGreaterThan(0);
      expect(st.quotaDimensions.length).toBeGreaterThan(0);
    }
  });

  it("cada tipo declara al menos un modo de ejecución válido", () => {
    for (const [, st] of entries) {
      expect(st.modes.length).toBeGreaterThan(0);
      for (const m of st.modes) expect(["agent", "managed"]).toContain(m);
    }
  });

  it("los servicios en modo agent declaran requiresCapability", () => {
    for (const [, st] of entries) {
      if (st.modes.includes("agent") && st.placement === "shared") {
        expect(st.requiresCapability).toBeTruthy();
      }
    }
  });
});

describe("getServiceType", () => {
  it("devuelve el tipo por su clave", () => {
    expect(getServiceType("web").displayName).toMatch(/web/i);
  });
  it("lanza si la clave es desconocida", () => {
    expect(() => getServiceType("nope" as ServiceTypeKey)).toThrow();
  });
});

describe("driverMode", () => {
  it("clasifica el prefijo del driver", () => {
    expect(driverMode("agent:web")).toBe("agent");
    expect(driverMode("managed:r2")).toBe("managed");
    expect(driverMode("provider:vps")).toBe("provider");
  });
});
