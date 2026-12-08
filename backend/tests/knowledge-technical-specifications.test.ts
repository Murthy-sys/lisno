import { describe, expect, it } from "vitest";
import { validateTechnicalDetails } from "../src/domain/knowledge-technical-specifications.js";
import { validateTechnicalDetails as sharedValidate } from "../../shared/knowledge/knowledgeTechnicalSpecifications";
import { validateKnowledgeSectionPayload } from "../src/domain/ai-estimator-knowledge-validation.js";
import { preserveLegacySpecificationTechnicalDetails } from "../src/services/knowledge-specification-legacy-technical.js";

describe("Material technical values and legacy Configuration compatibility", () => {
  it.each([undefined, {}, null, { length: { value: 12, unit: "mm" }, colour: "Grey" },
    { weight: { value: -1, unit: "kg" } }, { width: { value: 2 } }, { finish: "" },
    { datasheet: { id: "file-id", filename: "technical.pdf" } }, { unknown: true },
    { length: { value: Infinity, unit: "mm" } }])("keeps frontend and backend validation aligned for %j", value => {
    expect(validateTechnicalDetails(value, "details")).toEqual(sharedValidate(value, "details"));
  });
  it("retains legacy Configuration data without applying new material validation", () => {
    const payload = { specifications: [{ id: "spec-1", name: "Plywood", technicalDetails: { thickness: { value: 18 } } }] };
    expect(validateKnowledgeSectionPayload("pricing", payload)).toEqual([]);
    const edited = { specifications: [{ id: "spec-1", name: "Renamed" }] };
    preserveLegacySpecificationTechnicalDetails(payload, edited);
    expect(edited.specifications[0]).toMatchObject({ technicalDetails: payload.specifications[0].technicalDetails });
  });
  it("rejects new, copied or changed technical data in Configuration", () => {
    const saved = { specifications: [{ id: "one", name: "One", technicalDetails: { colour: "Grey" } }] };
    for (const next of [
      { specifications: [{ id: "two", name: "Copy", technicalDetails: { colour: "Grey" } }] },
      { specifications: [{ id: "one", name: "One", technicalDetails: { colour: "White" } }] }
    ]) expect(() => preserveLegacySpecificationTechnicalDetails(saved, next)).toThrow("Material Configuration");
    expect(() => preserveLegacySpecificationTechnicalDetails(saved, structuredClone(saved))).not.toThrow();
  });
});
