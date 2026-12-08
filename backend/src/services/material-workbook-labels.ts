import type { ClientSession } from "mongoose";
import { normalizeKnowledgeIdentity as normalize } from "../domain/ai-estimator-knowledge.js";
import type { KnowledgeMaterialItem, MaterialSpecificationField } from "../domain/ai-estimator-knowledge-material.js";
import { MaterialConfigurationAttachmentModel } from "../models/MaterialConfigurationAttachment.js";
import { AiEstimatorKnowledgeMaterialNameModel as Names } from "../models/AiEstimatorKnowledgeMaterialName.js";
import { AiEstimatorKnowledgeMaterialOptionModel } from "../models/AiEstimatorKnowledgeMaterialOption.js";
import { AiEstimatorKnowledgeMaterialSpecificationModel as Definition } from "../models/AiEstimatorKnowledgeMaterialSpecification.js";
import { AiEstimatorKnowledgeUomModel as Units } from "../models/AiEstimatorKnowledgeUom.js";
import { AiEstimatorKnowledgeVendorModel as Vendors } from "../models/AiEstimatorKnowledgeVendor.js";
import { resolveActiveMaterialDefinition, validateMaterialSpecificationFieldValue } from "./ai-estimator-knowledge-material-specification.service.js";
import { publicMaterialDetails } from "./ai-estimator-knowledge-material-details.service.js";
import { currentWorkBrands } from "./ai-estimator-knowledge-material.service.js";

export type WorkbookOption = {
  id: string;
  name: string;
  kind: "brand" | "material_type" | "material_category";
  categoryId?: string;
  active?: boolean;
};
type Specification = NonNullable<KnowledgeMaterialItem["specification"]>;
type SpecificationValue = Specification["values"][string];
type SpecificationByLabel = Record<string, SpecificationValue>;
type WorkbookSpecificationData = {
  row?: number;
  specification: string;
  value: SpecificationValue;
  unit?: string;
  brand?: string;
  productCode?: string;
};
type WorkbookSpecificationIssue = { message: string; row?: number; column?: string };
type WorkbookDefinition = { fields: MaterialSpecificationField[]; revisionNumber?: number };
type MaterialDetails = NonNullable<KnowledgeMaterialItem["details"]>;
type NamedReference = { name: string; id: string; aliases?: string[]; status?: string };
type MaterialNameOption = NamedReference & { categoryId: string; materialTypeId: string };
type WorkbookReferences = {
  materialName?: string;
  materialCategoryName?: string;
  materialUnitName?: string;
  packUnitName?: string;
};
type WorkbookCommercial = Omit<NonNullable<MaterialDetails["commercial"]>, "preferredVendorId" | "alternativeVendorIds"> & {
  preferredVendorName?: string;
  alternativeVendorNames?: string[];
};
type WorkbookDetails = Omit<MaterialDetails, "materialId" | "categoryId" | "materialUnitId" | "packUnitId" | "commercial"> & {
  commercial?: WorkbookCommercial;
};

export async function workbookOptions(ids: readonly string[], names: readonly string[], session?: ClientSession) {
  if (!ids.length && !names.length) return [];
  const options = await AiEstimatorKnowledgeMaterialOptionModel.find({
    kind: { $in: ["brand", "material_type", "material_category"] },
    $or: [{ _id: { $in: ids } }, { normalizedName: { $in: names.map(normalize) } }]
  }, "_id kind name categoryId active", { session }).lean().exec();
  return options.map(option => ({
    id: String(option._id), kind: option.kind, name: option.name, categoryId: option.categoryId, active: option.active
  }) as WorkbookOption);
}

export async function workbookWorkBrands(mainLineId: string, session?: ClientSession): Promise<WorkbookOption[]> {
  const result = await currentWorkBrands(mainLineId, session);
  return result.map(option => ({ ...option, kind: "brand" }));
}

function uniqueNamedReference(options: readonly NamedReference[], label: string, savedId?: string) {
  const normalized = normalize(label);
  const matched = new Set(options.filter(option =>
    (!option.status || option.status === "active" || option.id === savedId) &&
    [option.name, ...(option.aliases ?? [])].some(name => normalize(name) === normalized)).map(option => option.id));
  if (savedId && matched.has(savedId)) return savedId;
  if (matched.size === 1) return matched.values().next().value;
  return undefined;
}

export function matchWorkbookOption(options: readonly WorkbookOption[], kind: WorkbookOption["kind"], label: string, savedId?: string, categoryId?: string, savedCategoryId?: string) {
  return uniqueNamedReference(options.filter(option => option.kind === kind &&
    (kind !== "material_type" || !categoryId || option.categoryId === categoryId ||
      (option.id === savedId && !option.categoryId && categoryId === savedCategoryId)) &&
    (option.active !== false || option.id === savedId)), label, savedId);
}

/** An entered category takes precedence; saved stable parents disambiguate legacy updates. */
export function workbookTypeCategory(options: readonly WorkbookOption[], categoryName?: string, saved?: KnowledgeMaterialItem) {
  return categoryName ? matchWorkbookOption(options, "material_category", categoryName, saved?.details?.categoryId)
    : saved?.details?.categoryId ?? options.find(option => option.id === saved?.materialTypeId)?.categoryId;
}

function workbookUnits(ids: readonly string[], names: readonly string[], session?: ClientSession) {
  return Units.find({ $or: [
    { _id: { $in: ids } }, { nameNormalized: { $in: names } }, { codeNormalized: { $in: names } }
  ] }, "_id name code status", { session }).lean().exec();
}

function workbookVendors(ids: readonly string[], names: readonly string[], session?: ClientSession) {
  return Vendors.find({ $or: [
    { _id: { $in: ids } }, { nameNormalized: { $in: names } }, { codeNormalized: { $in: names } }
  ] }, "_id name code status", { session }).lean().exec();
}

export async function workbookReferenceLabels(items: readonly KnowledgeMaterialItem[]) {
  const names = items.flatMap(row => row.details?.materialId ? [row.details.materialId] : []);
  const units = items.flatMap(row => [row.details?.materialUnitId, row.details?.packUnitId]).filter((id): id is string => !!id);
  const vendors = items.flatMap(row => [
    row.details?.commercial?.preferredVendorId, ...(row.details?.commercial?.alternativeVendorIds ?? [])
  ]).filter((id): id is string => !!id);
  const materialRows = names.length
    ? await Names.find({ _id: { $in: names } }, "_id name").lean().exec() : [];
  return {
    names: new Map(materialRows.map(row => [String(row._id), row.name as string])),
    units: new Map((units.length ? await workbookUnits(units, []) : []).map(row => [String(row._id), row.name as string])),
    vendors: new Map((vendors.length ? await workbookVendors(vendors, []) : []).map(row => [String(row._id), row.name as string]))
  };
}

function exportedCommercial(commercial: NonNullable<MaterialDetails["commercial"]>, vendors: Map<string, string>): WorkbookCommercial {
  const { preferredVendorId, alternativeVendorIds, ...fields } = commercial;
  const preferredVendorName = preferredVendorId ? vendors.get(preferredVendorId) : undefined;
  const alternatives = alternativeVendorIds?.map(id => vendors.get(id));
  return {
    ...fields,
    ...(preferredVendorName && { preferredVendorName }),
    ...(alternatives?.every((name): name is string => name !== undefined) && { alternativeVendorNames: alternatives })
  };
}

export function exportWorkbookDetails(item: KnowledgeMaterialItem, labels: Awaited<ReturnType<typeof workbookReferenceLabels>>,
  categories: Map<string, string>, includePricing: boolean): WorkbookReferences & { details?: WorkbookDetails } {
  if (!item.details) return {};
  const { materialId, categoryId, materialUnitId, packUnitId, commercial, ...fields } = publicMaterialDetails(item.details, includePricing);
  return {
    materialName: materialId ? labels.names.get(materialId) : undefined,
    materialCategoryName: categoryId ? categories.get(categoryId) : undefined,
    materialUnitName: materialUnitId ? labels.units.get(materialUnitId) : undefined,
    packUnitName: packUnitId ? labels.units.get(packUnitId) : undefined,
    details: {
      ...fields,
      ...(commercial && Object.keys(commercial).length && { commercial: exportedCommercial(commercial, labels.vendors) })
    }
  };
}

type WorkbookDetailsInput = WorkbookReferences & { details?: WorkbookDetails };
export type WorkbookReferenceContext = {
  options: readonly WorkbookOption[];
  names: MaterialNameOption[];
  units: NamedReference[];
  vendors: readonly NamedReference[];
};

export async function loadWorkbookReferences(rows: readonly WorkbookDetailsInput[], options: readonly WorkbookOption[], session?: ClientSession, savedUnitIds: readonly string[] = [])
  : Promise<WorkbookReferenceContext> {
  const labelList = (values: readonly (string | undefined)[]) => [...new Set(values.flatMap(value => value ? [normalize(value)] : []))];
  const materialNames = labelList(rows.map(row => row.materialName));
  const unitNames = labelList(rows.flatMap(row => [row.materialUnitName, row.packUnitName]));
  const vendorNames = labelList(rows.flatMap(row => [
    row.details?.commercial?.preferredVendorName, ...(row.details?.commercial?.alternativeVendorNames ?? [])
  ]));
  const names = materialNames.length ? await Names.find({ normalizedName: { $in: materialNames } },
    "_id name categoryId materialTypeId", { session }).lean().exec() : [];
  const units = unitNames.length || savedUnitIds.length ? await workbookUnits(savedUnitIds, unitNames, session) : [];
  const vendors = vendorNames.length ? await workbookVendors([], vendorNames, session) : [];
  const option = (row: { _id: unknown; name: string; code?: string; status?: string }) => ({
    id: String(row._id), name: row.name, aliases: row.code ? [row.code] : undefined, status: row.status
  });
  return {
    options,
    names: names.map(row => ({ ...option(row), categoryId: row.categoryId, materialTypeId: row.materialTypeId })),
    units: units.map(option),
    vendors: vendors.map(option)
  };
}

export function resolveWorkbookDetails(
  input: WorkbookDetailsInput, references: WorkbookReferenceContext, materialTypeId?: string, saved?: MaterialDetails,
  inferLegacyCategory = false
): { details?: MaterialDetails; issues: { column: string; message: string }[] } {
  const issues: { column: string; message: string }[] = [];
  const unresolved = (column: string) => issues.push({ column, message: `Use a unique configured ${column.toLowerCase()} name or code.` });
  const { details: supplied } = input;
  const parent = inferLegacyCategory && materialTypeId
    ? references.options.find(option => option.kind === "material_type" && option.id === materialTypeId && option.active !== false)?.categoryId
    : undefined;
  if (!supplied && !input.materialName && !input.materialCategoryName && !input.materialUnitName && !input.packUnitName && !parent) {
    return { details: saved, issues };
  }
  const { commercial, product, quality, delivery, technicalDetails, ...fields } = supplied ?? {};
  const details: MaterialDetails = { ...saved, ...fields };
  if (parent && !details.categoryId && !input.materialCategoryName) details.categoryId = parent;
  if (technicalDetails) details.technicalDetails = { ...saved?.technicalDetails, ...technicalDetails };
  if (product) details.product = { ...saved?.product, ...product };
  if (quality) details.quality = { ...saved?.quality, ...quality };
  if (delivery) details.delivery = { ...saved?.delivery, ...delivery };
  if (input.materialCategoryName) {
    const id = matchWorkbookOption(references.options, "material_category", input.materialCategoryName, saved?.categoryId);
    if (id) details.categoryId = id;
    else unresolved("Material Category");
  }
  if (input.materialName && !issues.some(issue => issue.column === "Material Category")) {
    const available = references.names.filter(option =>
      option.materialTypeId === materialTypeId && (!details.categoryId || option.categoryId === details.categoryId));
    const id = uniqueNamedReference(available, input.materialName, saved?.materialId);
    if (!id) unresolved("Material Name");
    else {
      details.materialId = id;
      details.categoryId ??= available.find(option => option.id === id)!.categoryId;
    }
  }
  for (const [key, name, column] of [
    ["materialUnitId", input.materialUnitName, "Material Unit"], ["packUnitId", input.packUnitName, "Pack Unit"]
  ] as const) {
    if (!name) continue;
    const resolved = uniqueNamedReference(references.units, name, saved?.[key]);
    if (resolved) details[key] = resolved;
    else unresolved(column);
  }
  if (commercial) {
    const { preferredVendorName, alternativeVendorNames, ...rest } = commercial;
    details.commercial = { ...saved?.commercial, ...rest };
    if (preferredVendorName) {
      const id = uniqueNamedReference(references.vendors, preferredVendorName, saved?.commercial?.preferredVendorId);
      if (id) details.commercial.preferredVendorId = id;
      else unresolved("Preferred Vendor");
    }
    if (alternativeVendorNames) {
      const ids = alternativeVendorNames.map(name => uniqueNamedReference(references.vendors, name));
      if (ids.every((id): id is string => !!id)) details.commercial.alternativeVendorIds = ids;
      else unresolved("Alternative Vendors");
    }
  }
  return { details, issues };
}

export async function workbookSpecificationLabels(ids: readonly string[]) {
  if (!ids.length) return new Map<string, WorkbookDefinition>();
  const definitions = await Definition.find({ _id: { $in: ids } }, "_id fields revisionNumber").lean().exec();
  return new Map(definitions.map(definition => [String(definition._id), {
    fields: definition.fields as MaterialSpecificationField[], revisionNumber: definition.revisionNumber
  }]));
}

function uniqueByLabel<T extends { label: string }>(options: readonly T[], label: string) {
  const matches = options.filter(option => normalize(option.label) === normalize(label));
  return matches.length === 1 ? matches[0] : undefined;
}

export function specificationLabels(
  specification: Specification, fields: readonly MaterialSpecificationField[], scope?: "material" | "brand"
): SpecificationByLabel | undefined {
  const labels: [string, SpecificationByLabel[string]][] = [];
  for (const [id, value] of Object.entries(specification.values)) {
    const field = fields.find(candidate => candidate.id === id);
    if (!field) return;
    if (scope && (field.scope ?? "material") !== scope) continue;
    const key = fieldReference(fields, field);
    if (field.kind === "choice" || field.kind === "multi_choice") {
      const choices = (Array.isArray(value) ? value : [value]).map(choiceId => {
        const choice = field.choices?.find(candidate => candidate.id === choiceId);
        return choice ? (uniqueByLabel(field.choices ?? [], choice.label) ? choice.label : choice.id)
          : field.allowCustomValues && typeof choiceId === "string" ? choiceId : undefined;
      });
      if (!choices.every((choice): choice is string => !!choice)) return;
      labels.push([key, Array.isArray(value) ? choices : choices[0]!]);
    } else {
      labels.push([key, value]);
    }
  }
  return Object.fromEntries(labels);
}

function fieldReference(fields: readonly MaterialSpecificationField[], field: MaterialSpecificationField) {
  return uniqueByLabel(fields, field.label) && !fields.some(candidate => candidate.id === field.label && candidate.id !== field.id)
    ? field.label : field.id;
}

export function workbookSpecificationData(specification: Specification, definition: WorkbookDefinition, brand?: string, productCode?: string) {
  const { fields } = definition;
  return fields.flatMap(field => {
    if (field.active === false && !Object.hasOwn(specification.values, field.id)) return [];
    const brandScope = field.scope === "brand";
    if (brandScope && !brand) return [];
    const shown = specificationLabels({ ...specification, values: { [field.id]: specification.values[field.id]! } }, fields);
    const token = fieldReference(fields, field);
    const value = shown?.[token] ?? specification.values[field.id] ?? "";
    return [{ specification: token, value, unit: field.unit, ...(brandScope && { brand, productCode }) }];
  });
}

export function workbookSpecificationReferences(
  materialType: string, materialCategory: string | undefined, definition: WorkbookDefinition, mode: "saved" | "template" = "saved"
) {
  const fields = mode === "template" ? definition.fields
    .filter(field => field.active !== false)
    .map((field, index) => ({ field, index }))
    .sort((a, b) => (a.field.groupOrder ?? 0) - (b.field.groupOrder ?? 0) ||
      (a.field.displayOrder ?? a.index) - (b.field.displayOrder ?? b.index))
    .map(({ field }) => field) : definition.fields;
  return fields.map(field => ({
    materialType, materialCategory, version: definition.revisionNumber,
    group: field.groupLabel, key: mode === "template" ? field.id : fieldReference(definition.fields, field), label: field.label,
    scope: field.scope ?? "material", format: field.kind,
    allowCustomValues: field.allowCustomValues, allowedValues: field.choices?.map(choice => choice.label), unit: field.unit, required: field.required
  }));
}

function toChoiceValue(field: MaterialSpecificationField, value: SpecificationValue): SpecificationValue {
  if (field.kind !== "choice" && field.kind !== "multi_choice") return value;
  const match = (label: string) => uniqueByLabel(field.choices ?? [], label)?.id
    ?? field.choices?.find(choice => choice.id === label)?.id ?? label;
  if (Array.isArray(value)) return value.map(match);
  if (field.kind === "multi_choice" && typeof value === "string" && value.startsWith("[")) {
    try {
      const choices: unknown = JSON.parse(value);
      if (Array.isArray(choices) && choices.length <= 50 && choices.every(choice => typeof choice === "string")) {
        return choices.map(match);
      }
    } catch {
      // Preserve the value for the typed validator's error.
    }
  }
  return typeof value === "string" ? match(value) : value;
}

const normalizedComparison = (value: SpecificationValue) => JSON.stringify(Array.isArray(value) ? [...value].sort() : value);

export async function resolveWorkbookSpecification(
  labels: SpecificationByLabel, materialTypeId: string | undefined, previous?: Specification, session?: ClientSession,
  categoryId?: string, brandLabels?: SpecificationByLabel,
  childRows: readonly WorkbookSpecificationData[] = [], technical?: Specification, mainLineId?: string
): Promise<{ specification: Specification; sourceRows: Map<string, number> } | WorkbookSpecificationIssue> {
  const definition = materialTypeId && (previous
    ? await Definition.findOne({ materialTypeId, _id: previous.definitionId, status: { $in: ["active", "category_active", "retired"] } },
      "_id fields", { session }).lean().exec()
    : await resolveActiveMaterialDefinition(materialTypeId, categoryId, session));
  if (!definition) return { message: "No saved specification is available for this Material Type.", row: childRows[0]?.row,
    column: "Specification" };
  const definitionId = String(definition._id);
  if (technical && technical.definitionId !== definitionId) {
    return { message: "Use the applicable published or saved specification when combining workbook formats." };
  }
  const fields = definition.fields as MaterialSpecificationField[];
  const values: Specification["values"] = { ...previous?.values };
  const sourceRows = new Map<string, number>();
  const submitted = new Map<string, { value: SpecificationValue; source: "json" | "sheet" }>();
  const inputs = [
    ...Object.entries(technical?.values ?? {}).map(([specification, value]) => ({ specification, value, technical: true })),
    ...Object.entries(labels).map(([specification, value]) => ({ specification, value })),
    ...Object.entries(brandLabels ?? {}).map(([specification, value]) => ({ specification, value, brand: "Brand Products" })),
    ...childRows
  ] as (WorkbookSpecificationData & { technical?: boolean })[];

  for (const input of inputs) {
    const { specification, unit, brand, row } = input;
    const child = row !== undefined;
    const issue = (column: string, message: string) => ({ message, row, column });
    const field = fields.find(candidate => candidate.id === specification)
      ?? (input.technical ? undefined : uniqueByLabel(fields, specification));
    if (!field) return issue("Specification", 'Use a unique configured specification field name or key for "' + specification + '".');
    if ((brand && field.scope !== "brand") || (child && !brand && field.scope === "brand")) {
      return issue("Brand", brand ? 'Leave Brand blank for "' + field.label + '".' : 'Enter a Brand for "' + field.label + '".');
    }
    if (unit && (!field.unit || normalize(unit) !== normalize(field.unit))) {
      return issue("Unit", field.unit ? 'Use the published unit "' + field.unit + '".' : "Leave Unit blank for this specification.");
    }
    let value = input.technical ? input.value : toChoiceValue(field, input.value);
    // A saved custom value can share a configured choice's display label. Preserve
    // its identity when an exported workbook comes back unchanged.
    const priorValue = previous?.values[field.id];
    if (!input.technical && priorValue !== undefined && (field.kind === "choice" || field.kind === "multi_choice")) {
      const priorDisplay = specificationLabels({ definitionId, values: { [field.id]: priorValue } }, fields)?.[fieldReference(fields, field)];
      let submittedDisplay = input.value;
      if (field.kind === "multi_choice" && typeof submittedDisplay === "string") {
        try {
          const parsed: unknown = JSON.parse(submittedDisplay);
          if (Array.isArray(parsed) && parsed.every(entry => typeof entry === "string")) submittedDisplay = parsed;
        } catch { /* Leave non-JSON input to the normal field validator. */ }
      }
      if (Array.isArray(priorValue) && Array.isArray(priorDisplay) && Array.isArray(submittedDisplay)) {
        const available = priorDisplay.map((display, index) => ({ display, value: priorValue[index]! }));
        value = submittedDisplay.map(display => {
          const match = available.findIndex(entry => entry.display === display);
          if (match >= 0) return available.splice(match, 1)[0]!.value;
          const resolved = toChoiceValue(field, [display]);
          return Array.isArray(resolved) ? resolved[0]! : display;
        });
      }
      if (priorDisplay !== undefined && normalizedComparison(priorDisplay) === normalizedComparison(submittedDisplay) &&
        validateMaterialSpecificationFieldValue(field, priorValue) !== undefined) value = priorValue;
    }
    if (child && field.kind === "boolean" && typeof value === "string" && /^(yes|no|true|false)$/iu.test(value)) {
      value = /^(yes|true)$/iu.test(value);
    }
    const canonical = validateMaterialSpecificationFieldValue(field, value);
    if (canonical === undefined) return issue("Value", 'Enter a valid value for "' + field.label + '".');
    const isDatasheet = [field.id, field.label].some(label => label.toLowerCase().replace(/[\s_-]/gu, "") === "technicaldatasheet");
    if (mainLineId && field.kind === "file" && isDatasheet) {
      const attachment = await MaterialConfigurationAttachmentModel.exists({
        _id: canonical, mainLineId, mimeType: "application/pdf"
      }).session(session ?? null);
      if (!attachment) return issue("Value", "Choose a PDF datasheet uploaded to this Main Line.");
    }
    const existing = submitted.get(field.id);
    if (existing) {
      if (!child || existing.source === "sheet") return issue("Specification", 'Enter "' + field.label + '" only once per material or brand.');
      if (normalizedComparison(existing.value) !== normalizedComparison(canonical)) {
        return issue("Value", 'Resolve the conflicting worksheet and JSON values for "' + field.label + '".');
      }
    }
    submitted.set(field.id, { value: canonical, source: child ? "sheet" : "json" });
    values[field.id] = canonical;
    if (child) sourceRows.set(field.id, row);
  }
  return { specification: { definitionId, values }, sourceRows };
}
