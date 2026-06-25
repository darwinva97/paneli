import { describe, it, expect } from "vitest";
import { t, resolveLocale } from "./i18n";

describe("i18n", () => {
  it("t traduce por locale y cae a es ante clave/locale desconocido", () => {
    expect(t("es", "nav.sites")).toBe("Sitios web");
    expect(t("en", "nav.sites")).toBe("Websites");
    expect(t("en", "login.signin")).toBe("Sign in");
  });

  it("resolveLocale: query > cookie > brand > es; valida el valor", () => {
    expect(resolveLocale({ query: "en" })).toBe("en");
    expect(resolveLocale({ cookie: "en" })).toBe("en");
    expect(resolveLocale({ brand: "en" })).toBe("en");
    expect(resolveLocale({})).toBe("es");
    expect(resolveLocale({ query: "xx" })).toBe("es"); // inválido → es
    expect(resolveLocale({ query: "en", cookie: "es" })).toBe("en"); // query gana
  });
});
