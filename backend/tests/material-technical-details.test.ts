import { MATERIAL_TECHNICAL_FIELDS } from "../../shared/knowledge/knowledgeTechnicalSpecifications.js";
import { exportMaterialTechnical, materialTechnicalFields, materialTechnicalReferences, resolveMaterialTechnical } from "../src/services/material-workbook-technical.js";
import { describe, expect, it } from "vitest";
import { materialItemDetailsSchema } from "../src/domain/ai-estimator-knowledge-material.js";
import { resolveWorkbookDetails } from "../src/services/material-workbook-labels.js";

describe("Material technical details contract", () => {
  it("keeps workbook descriptors aligned with the shared form contract", () => {
    expect(materialTechnicalFields.map(([key, label, kind]) => ({ key, label, kind })))
      .toEqual(MATERIAL_TECHNICAL_FIELDS.map(({ key, label, kind }) => ({ key, label, kind })));
    expect(materialTechnicalReferences("Type").map(({ key, scope }) => ({ key, scope })))
      .toEqual(MATERIAL_TECHNICAL_FIELDS.map(({ key, scope }) => ({ key: `technical.${key}`, scope })));
  });
  it("round trips exponential measurement values and rejects overflow", async () => {
    for (const value of [1e-7, 1e21]) {
      const details = { technicalDetails: { length: { value, unit: "mm" } } };
      const rows = exportMaterialTechnical(details).filter(row => row.value !== "");
      expect(await resolveMaterialTechnical(rows, details, "unused")).toEqual({ details, issues: [] });
    }
    expect((await resolveMaterialTechnical([{ specification: "technical.length", value: "1e999", unit: "mm" }], undefined, "unused")).issues).toHaveLength(1);
  });
  it("accepts explicit zero, leaves omitted measurements absent and keeps product identity canonical", () => {
    const details = { technicalDetails: { length: { value: 0, unit: "mm" }, warrantyPeriod: { value: 2, unit: "years" } },
      product: { model: "Original model", code: "A-1", warrantyMonths: 24 } };
    expect(materialItemDetailsSchema.parse(details)).toEqual(details);
    for (const technicalDetails of [{ length: { value: -1, unit: "mm" } }, { length: { value: 1 } },
      { length: { value: Number.POSITIVE_INFINITY, unit: "mm" } }, { length: { value: 1, unit: " " } },
      { productModel: "duplicate" }, { datasheet: { id: "duplicate", filename: "file.pdf" } }]) {
      expect(materialItemDetailsSchema.safeParse({ technicalDetails }).success).toBe(false);
    }
  });
  it("merges partial workbook details while retaining saved technical and commercial properties", () => {
    expect(resolveWorkbookDetails({ details: { technicalDetails: { width: { value: 2, unit: "cm" } } } },
      { options: [], names: [], units: [], vendors: [] }, undefined,
      { technicalDetails: { colour: "Grey", length: { value: 0, unit: "mm" } }, product: { code: "unchanged" } }).details)
      .toEqual({ technicalDetails: { colour: "Grey", length: { value: 0, unit: "mm" }, width: { value: 2, unit: "cm" } }, product: { code: "unchanged" } });
  });
});
