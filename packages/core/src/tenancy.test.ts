import { describe, it, expect } from "vitest";
import { TenantTree, type TenantNode } from "./tenancy";

//        owner
//        ├─ A (cliente directo)
//        ├─ X (reseller) ─ X1, X2
//        └─ Y (reseller) ─ Y1
const NODES: TenantNode[] = [
  { id: "owner", parentId: null },
  { id: "A", parentId: "owner" },
  { id: "X", parentId: "owner" },
  { id: "X1", parentId: "X" },
  { id: "X2", parentId: "X" },
  { id: "Y", parentId: "owner" },
  { id: "Y1", parentId: "Y" },
];
const tree = new TenantTree(NODES);

describe("subtree (scoping + roll-up)", () => {
  it("owner abarca todo el árbol", () => {
    expect(tree.subtree("owner").sort()).toEqual(["A", "X", "X1", "X2", "Y", "Y1", "owner"]);
  });
  it("reseller abarca solo su subárbol (incluido él mismo)", () => {
    expect(tree.subtree("X").sort()).toEqual(["X", "X1", "X2"]);
  });
  it("una hoja se abarca a sí misma", () => {
    expect(tree.subtree("X1")).toEqual(["X1"]);
  });
});

describe("ancestors", () => {
  it("devuelve la cadena hacia la raíz (más cercano primero)", () => {
    expect(tree.ancestors("X1")).toEqual(["X", "owner"]);
  });
  it("la raíz no tiene ancestros", () => {
    expect(tree.ancestors("owner")).toEqual([]);
  });
});

describe("canAccess (la regla de scoping)", () => {
  it("el owner accede a cualquier tenant (incluso indirecto)", () => {
    expect(tree.canAccess("owner", "Y1")).toBe(true);
  });
  it("un reseller accede a sus propios clientes", () => {
    expect(tree.canAccess("X", "X1")).toBe(true);
  });
  it("un reseller NO accede a clientes de otro reseller", () => {
    expect(tree.canAccess("X", "Y1")).toBe(false);
  });
  it("un reseller NO accede hacia arriba (al owner)", () => {
    expect(tree.canAccess("X", "owner")).toBe(false);
  });
  it("acceso a sí mismo", () => {
    expect(tree.canAccess("X", "X")).toBe(true);
  });
});

describe("isRoot", () => {
  it("la raíz no tiene padre", () => {
    expect(tree.isRoot("owner")).toBe(true);
    expect(tree.isRoot("X")).toBe(false);
  });
});

describe("robustez", () => {
  it("no entra en bucle ante un ciclo accidental", () => {
    const cyclic = new TenantTree([
      { id: "a", parentId: "b" },
      { id: "b", parentId: "a" },
    ]);
    expect(cyclic.ancestors("a").length).toBeLessThan(5);
    expect(() => cyclic.subtree("a")).not.toThrow();
  });
});
