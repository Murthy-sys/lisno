import { describe, expect, it } from "vitest";
import { buildMaterialMasterReconciliation } from "../src/operations/material-master-catalogue-reconciliation.js";

const category = (_id: string, name: string) => ({ _id, kind: "material_category", name, normalizedName: name.toLowerCase() });
const type = (_id: string, categoryId?: string) => ({ _id, kind: "material_type", name: "Vitrified Tiles", normalizedName: "vitrified tiles",
  ...(categoryId ? { categoryId } : {}) });
const categories = [category("floor", "Flooring & Tiles"), category("other", "Other category")];
const build = (options: Parameters<typeof buildMaterialMasterReconciliation>[1], evidence: Parameters<typeof buildMaterialMasterReconciliation>[2] = []) =>
  buildMaterialMasterReconciliation("isolated-fixture", options, evidence, true);

describe("Category-scoped catalogue reconciliation", () => {
  it("reuses the exact saved category match regardless of same-name input ordering", () => {
    const options = [...categories, type("correct", "floor"), type("different", "other"), type("unlinked")];
    const report = build(options);
    expect(build([...options].reverse())).toEqual(report);
    expect(report.seed.filter(row => row.name === "Vitrified Tiles")).toEqual([]);
    expect(report.seedConflicts.filter(row => row.name === "Vitrified Tiles")).toEqual([]);
    expect(report.backfill).toEqual([]);
  });

  it("matches an inferred category without selecting a different category's saved type", () => {
    const report = build([...categories, type("inferred"), type("different", "other")],
      [{ materialTypeId: "inferred", categoryId: "floor", source: "material_name" }]);
    expect(report.backfill).toEqual([{ typeId: "inferred", categoryId: "floor", expectedVersion: undefined }]);
    expect(report.seed.filter(row => row.name === "Vitrified Tiles")).toEqual([]);
    expect(report.seedConflicts.filter(row => row.name === "Vitrified Tiles")).toEqual([]);
  });

  it("does not backfill an inferred type into an occupied category/name identity", () => {
    const report = build([...categories, type("saved", "floor"), type("inferred")],
      [{ materialTypeId: "inferred", categoryId: "floor", source: "material_name" }]);
    expect(report.backfill).toEqual([]);
    expect(report.reconciliations.find(row => row.typeId === "inferred")).toMatchObject({ status: "conflicting_evidence", categoryId: "floor" });
    expect(report.seed.filter(row => row.name === "Vitrified Tiles")).toEqual([]);
  });

  it("reports ambiguous legacy matches and prevents competing inferred backfills", () => {
    const options = [...categories, type("legacy-a"), type("legacy-b")];
    const report = build(options, [
      { materialTypeId: "legacy-a", categoryId: "floor", source: "material_name" },
      { materialTypeId: "legacy-b", categoryId: "floor", source: "revision" }
    ]);
    expect(report.backfill).toEqual([]);
    expect(report.reconciliations.map(row => row.status)).toEqual(["conflicting_evidence", "conflicting_evidence"]);
    expect(report.seedConflicts.filter(row => row.name === "Vitrified Tiles")).toEqual([
      { kind: "material_type", name: "Vitrified Tiles", existingId: "legacy-a", reason: "missing_parent" },
      { kind: "material_type", name: "Vitrified Tiles", existingId: "legacy-b", reason: "missing_parent" }
    ]);
    const duplicateSaved = build([...categories, type("duplicate-a", "floor"), type("duplicate-b", "floor")]);
    expect(duplicateSaved.seedConflicts.filter(row => row.name === "Vitrified Tiles")).toHaveLength(2);
    expect(duplicateSaved.seedConflicts.filter(row => row.name === "Vitrified Tiles").every(row => row.reason === "ambiguous_identity")).toBe(true);
  });

  it("retains inactive exact-match and mismatched-parent conflict reporting", () => {
    const inactive = build([...categories, { ...type("inactive", "floor"), active: false }, type("different", "other")]);
    expect(inactive.seedConflicts.filter(row => row.name === "Vitrified Tiles")).toEqual([
      { kind: "material_type", name: "Vitrified Tiles", existingId: "inactive", reason: "inactive" }
    ]);
    expect(build([...categories, type("different", "other")]).seedConflicts).toContainEqual({
      kind: "material_type", name: "Vitrified Tiles", existingId: "different", reason: "parent_mismatch"
    });
  });
});
