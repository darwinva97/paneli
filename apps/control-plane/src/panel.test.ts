import { describe, it, expect } from "vitest";
import { loginView, dashboardView, roleLabel } from "./panel";

describe("panel — vistas", () => {
  it("loginView tiene el formulario de email/contraseña", () => {
    const h = loginView("Paneli");
    expect(h).toContain("<form");
    expect(h).toContain('name="email"');
    expect(h).toContain('name="password"');
    expect(h).toContain("/api/auth/sign-in/email");
  });

  it("dashboard owner muestra la vista global y los tenants del alcance", () => {
    const h = dashboardView({
      brandName: "Paneli",
      role: "owner_admin",
      tenantId: "10000000-0000-0000-0000-000000000000",
      scopeTenants: ["10000000-0000-0000-0000-000000000000", "20000000-0000-0000-0000-000000000000"],
      subscriptions: [{ id: "s1", tenantId: "10000000-0000-0000-0000-000000000000" }],
    });
    expect(h).toContain("Administración");
    expect(h).toContain("vista global");
    expect(h).toContain("Tenants en tu alcance (2)");
    expect(h).toContain("Clientes / suscripciones (1)");
  });

  it("dashboard reseller usa su encabezado y nota propios", () => {
    const h = dashboardView({ brandName: "Paneli", role: "reseller_admin", tenantId: "20000000-0000-0000-0000-000000000000", scopeTenants: ["20000000-0000-0000-0000-000000000000"], subscriptions: [] });
    expect(h).toContain("Panel de Reseller");
    expect(h).toContain("tus clientes");
  });

  it("dashboard cliente muestra su propia vista", () => {
    const h = dashboardView({ brandName: "Paneli", role: "customer", tenantId: "x", scopeTenants: ["x"], subscriptions: [] });
    expect(h).toContain("Mi panel");
  });

  it("roleLabel traduce los roles", () => {
    expect(roleLabel("owner_admin")).toContain("Owner");
    expect(roleLabel("reseller_admin")).toBe("Reseller");
  });
});
