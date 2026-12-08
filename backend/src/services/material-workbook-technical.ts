import type { ClientSession } from "mongoose";
import { materialItemDetailsSchema, type KnowledgeMaterialItem } from "../domain/ai-estimator-knowledge-material.js";
import { MaterialConfigurationAttachmentModel } from "../models/MaterialConfigurationAttachment.js";

type Details = NonNullable<KnowledgeMaterialItem["details"]>;
type Row = { source?: "material_column"; row?: number; specification: string; value: string | boolean | string[]; unit?: string; brand?: string; productCode?: string };
export const materialTechnicalFields = [
  ["length", "Length", "measurement"], ["width", "Width", "measurement"], ["height", "Height", "measurement"],
  ["thickness", "Thickness", "measurement"], ["diameter", "Diameter", "measurement"], ["weight", "Weight", "measurement"],
  ["colour", "Colour", "text"], ["finish", "Finish", "text"], ["materialGrade", "Material Grade", "text"],
  ["materialComposition", "Material Composition", "text"], ["productModel", "Product Model", "text"],
  ["productCode", "Product Code", "text"], ["technicalRating", "Technical Rating", "measurement"],
  ["warrantyPeriod", "Warranty Period", "measurement"], ["datasheet", "Technical Datasheet", "file"]
] as const;
export const isMaterialTechnicalKey = (key: string) => key.startsWith("technical.");

export function exportMaterialTechnical(details?: Details, brand?: string): Row[] {
  return materialTechnicalFields.map(([key]) => {
    const value = key === "productModel" ? details?.product?.model : key === "productCode" ? details?.product?.code
      : key === "datasheet" ? details?.product?.datasheetId : details?.technicalDetails?.[key];
    return { specification: `technical.${key}`, value: typeof value === "object" ? String(value.value) : value ?? "",
      ...(typeof value === "object" && { unit: value.unit }), ...(brand && { brand, productCode: details?.product?.code }) };
  });
}

export function materialTechnicalReferences(materialType: string, materialCategory?: string) {
  return materialTechnicalFields.map(([key, label, format]) => ({ materialType, materialCategory, key: `technical.${key}`,
    label, format, scope: "brand" as const, required: false, group: "Technical Specifications" }));
}

export async function resolveMaterialTechnical(rows: readonly Row[], saved: Details | undefined, mainLineId: string, session?: ClientSession) {
  const details: Details = { ...saved };
  const issues: { source?: "material_column"; specification: string; row?: number; column: string; message: string }[] = [];
  const seen = new Map<string, Row>();
  for (const row of rows) {
    const field = materialTechnicalFields.find(([key]) => `technical.${key}` === row.specification);
    const fail = (column: string, message: string) => issues.push({ source: row.source, specification: row.specification, row: row.row, column, message });
    if (!field) { fail("Specification", "Use a supported technical field key."); continue; }
    const previous = seen.get(row.specification);
    if (previous) {
      const sameValue = field[2] === "measurement"
        ? typeof previous.value === "string" && typeof row.value === "string" &&
          /^(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/u.test(row.value) &&
          Number(previous.value) === Number(row.value) && previous.unit === row.unit
        : previous.value === row.value && previous.unit === row.unit;
      if (sameValue && (previous.source === "material_column" || row.source === "material_column")) {
        if (!row.source) seen.set(row.specification, row);
        continue;
      }
      fail("Specification", "Enter each technical field only once per material or brand."); continue;
    }
    seen.set(row.specification, row);
    const [key, , kind] = field;
    if (typeof row.value !== "string") { fail("Value", "Enter a text or numeric value."); continue; }
    if (kind !== "measurement" && row.unit) { fail("Unit", "Leave Unit blank for this technical field."); continue; }
    if (kind === "measurement" && (!row.unit || !/^(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/u.test(row.value) || !Number.isFinite(Number(row.value)))) {
      fail(row.unit ? "Value" : "Unit", "Enter a nonnegative number and unit."); continue;
    }
    if (key === "datasheet") {
      if (!await MaterialConfigurationAttachmentModel.exists({ _id: row.value, mainLineId, mimeType: "application/pdf" }).session(session ?? null)) {
        fail("Value", "Choose a PDF datasheet uploaded to this Main Line."); continue;
      }
      details.product = { ...details.product, datasheetId: row.value };
    } else if (key === "productModel" || key === "productCode") {
      details.product = { ...details.product, [key === "productModel" ? "model" : "code"]: row.value };
    } else {
      details.technicalDetails = { ...details.technicalDetails,
        [key]: kind === "measurement" ? { value: Number(row.value), unit: row.unit } : row.value };
    }
    const parsed = materialItemDetailsSchema.safeParse(details);
    if (!parsed.success) fail("Value", parsed.error.issues[0]?.message ?? "Enter a valid technical value.");
  }
  return { details, issues };
}
