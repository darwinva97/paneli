import { describe, it, expect } from "vitest";
import { VPS_SUBMODULES, VPS_TEMPLATES, defaultVpsInstance } from "./vps";

describe("vps — submódulos, plantillas e instancia por defecto", () => {
  it("VPS_SUBMODULES: Resumen/OS/Acceso listos; Backups/Firewall pendientes", () => {
    const ready = (k: string) => VPS_SUBMODULES.find((s) => s.key === k)?.ready;
    expect(ready("overview")).toBe(true);
    expect(ready("os")).toBe(true);
    expect(ready("access")).toBe(true);
    expect(ready("backups")).toBe(false);
  });

  it("VPS_TEMPLATES incluye Ubuntu y Docker", () => {
    const keys = VPS_TEMPLATES.map((t) => t.key);
    expect(keys).toContain("ubuntu-22.04");
    expect(keys).toContain("docker");
  });

  it("defaultVpsInstance es determinista y arranca encendida", () => {
    const a = defaultVpsInstance("vps-abc");
    const b = defaultVpsInstance("vps-abc");
    expect(a).toEqual(b);
    expect(a.power).toBe("running");
    expect(a.ip).toMatch(/^203\.0\.113\.\d+$/);
  });
});
