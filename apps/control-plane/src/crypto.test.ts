import { describe, it, expect } from "vitest";
import { encryptSecret, decryptSecret } from "./crypto";

// Clave de prueba: 32 bytes en base64.
const KEY = btoa(String.fromCharCode(...Array.from({ length: 32 }, (_, i) => i + 1)));

describe("crypto (secretos en reposo)", () => {
  it("cifra y descifra (roundtrip) con clave", async () => {
    const enc = await encryptSecret("tok-secreto", KEY);
    expect(enc.startsWith("enc:v1:")).toBe(true);
    expect(enc).not.toContain("tok-secreto");
    expect(await decryptSecret(enc, KEY)).toBe("tok-secreto");
  });

  it("sin clave es no-op (degradación elegante)", async () => {
    expect(await encryptSecret("x", undefined)).toBe("x");
    expect(await decryptSecret("x", undefined)).toBe("x");
  });

  it("descifrar un valor en claro lo devuelve tal cual (compat. datos antiguos)", async () => {
    expect(await decryptSecret("plano", KEY)).toBe("plano");
  });

  it("ivs distintos producen cifrados distintos", async () => {
    const a = await encryptSecret("igual", KEY);
    const b = await encryptSecret("igual", KEY);
    expect(a).not.toBe(b);
    expect(await decryptSecret(a, KEY)).toBe("igual");
    expect(await decryptSecret(b, KEY)).toBe("igual");
  });
});
