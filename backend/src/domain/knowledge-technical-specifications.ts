// Keep validation aligned with shared/knowledge/knowledgeTechnicalSpecifications.ts; covered by parity tests.
/** Optional descriptive details; never used as pricing inputs. */
export type TechnicalMeasurement = { readonly value: number; readonly unit: string };
export type KnowledgeTechnicalDetails = {
  readonly length?: TechnicalMeasurement;
  readonly width?: TechnicalMeasurement;
  readonly height?: TechnicalMeasurement;
  readonly thickness?: TechnicalMeasurement;
  readonly diameter?: TechnicalMeasurement;
  readonly weight?: TechnicalMeasurement;
  readonly technicalRating?: TechnicalMeasurement;
  readonly warrantyPeriod?: TechnicalMeasurement;
  readonly colour?: string;
  readonly finish?: string;
  readonly materialGrade?: string;
  readonly materialComposition?: string;
  readonly productModel?: string;
  readonly productCode?: string;
  readonly datasheet?: { readonly id: string; readonly filename: string };
};
export const TECHNICAL_MEASUREMENT_KEYS = ["length", "width", "height", "thickness", "diameter", "weight", "technicalRating", "warrantyPeriod"] as const;
export const TECHNICAL_TEXT_KEYS = ["colour", "finish", "materialGrade", "materialComposition", "productModel", "productCode"] as const;
const object = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);

export function validateTechnicalDetails(value: unknown, path: string): readonly { path: string; message: string }[] {
  const issues: { path: string; message: string }[] = [];
  if (value === undefined) return issues;
  if (!object(value)) return [{ path, message: "Technical specifications must be an object." }];
  const allowed = new Set<string>([...TECHNICAL_MEASUREMENT_KEYS, ...TECHNICAL_TEXT_KEYS, "datasheet"]);
  for (const key of Object.keys(value)) if (!allowed.has(key)) issues.push({ path: `${path}.${key}`, message: "Unknown technical specification field." });
  const text = (entry: unknown, field: string, max: number) => {
    if (typeof entry !== "string" || !entry.trim() || entry !== entry.trim() || entry.length > max) {
      issues.push({ path: field, message: `Enter text without surrounding spaces, up to ${max} characters.` });
    }
  };
  for (const key of TECHNICAL_MEASUREMENT_KEYS) {
    if (!Object.hasOwn(value, key)) continue;
    const pair = value[key];
    const field = `${path}.${key}`;
    if (!object(pair)) { issues.push({ path: field, message: "Enter a number and unit." }); continue; }
    for (const property of Object.keys(pair)) if (property !== "value" && property !== "unit") issues.push({ path: `${field}.${property}`, message: "Unknown measurement property." });
    if (typeof pair.value !== "number" || !Number.isFinite(pair.value) || pair.value < 0) issues.push({ path: `${field}.value`, message: "Enter a finite number of zero or greater." });
    text(pair.unit, `${field}.unit`, 80);
  }
  for (const key of TECHNICAL_TEXT_KEYS) if (Object.hasOwn(value, key)) text(value[key], `${path}.${key}`, 240);
  if (Object.hasOwn(value, "datasheet")) {
    const file = value.datasheet;
    if (!object(file)) issues.push({ path: `${path}.datasheet`, message: "Select an uploaded PDF datasheet." });
    else {
      for (const key of Object.keys(file)) if (key !== "id" && key !== "filename") issues.push({ path: `${path}.datasheet.${key}`, message: "Unknown datasheet property." });
      text(file.id, `${path}.datasheet.id`, 240);
      text(file.filename, `${path}.datasheet.filename`, 240);
    }
  }
  return issues;
}
