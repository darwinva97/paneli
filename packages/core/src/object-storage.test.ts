import { describe, it, expect } from "vitest";
import { isValidBucketName, normalizeAccess, defaultStorageInfo, formatBytes } from "./object-storage";

describe("object-storage (helpers puros)", () => {
  it("isValidBucketName acepta nombres S3 DNS-safe y rechaza inválidos", () => {
    expect(isValidBucketName("mis-archivos")).toBe(true);
    expect(isValidBucketName("backups2026")).toBe(true);
    expect(isValidBucketName("ab")).toBe(false); // muy corto
    expect(isValidBucketName("-leading")).toBe(false);
    expect(isValidBucketName("trailing-")).toBe(false);
    expect(isValidBucketName("Mayus")).toBe(false);
    expect(isValidBucketName("con.punto")).toBe(false);
    expect(isValidBucketName("espacio aqui")).toBe(false);
  });

  it("normalizeAccess solo deja private|public (private por defecto)", () => {
    expect(normalizeAccess("public")).toBe("public");
    expect(normalizeAccess("private")).toBe("private");
    expect(normalizeAccess("otro")).toBe("private");
    expect(normalizeAccess(undefined)).toBe("private");
  });

  it("defaultStorageInfo deriva un endpoint del ref", () => {
    const info = defaultStorageInfo("storage-tenant-xyz");
    expect(info.provider).toBe("r2");
    expect(info.endpoint).toContain("s3.paneli.app");
  });

  it("formatBytes es legible", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2 KB");
    expect(formatBytes(5 * 1024 * 1024 * 1024)).toBe("5 GB");
  });
});
