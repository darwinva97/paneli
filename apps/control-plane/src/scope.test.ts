import { describe, it, expect } from "vitest";
import { TenantTree } from "@paneli/core";
import { assertAccess, scopeTenantIds, ForbiddenError } from "./scope";

const tree = new TenantTree([
  { id: "owner", parentId: null },
  { id: "X", parentId: "owner" },
  { id: "X1", parentId: "X" },
  { id: "Y", parentId: "owner" },
]);

describe("scope", () => {
  it("scopeTenantIds devuelve el subárbol", () => {
    expect(scopeTenantIds(tree, "X").sort()).toEqual(["X", "X1"]);
  });
  it("assertAccess permite dentro del subárbol", () => {
    expect(() => assertAccess(tree, "X", "X1")).not.toThrow();
  });
  it("assertAccess lanza ForbiddenError fuera del subárbol", () => {
    expect(() => assertAccess(tree, "X", "Y")).toThrow(ForbiddenError);
  });
});
