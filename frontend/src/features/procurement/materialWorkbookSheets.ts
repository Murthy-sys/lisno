import { HIERARCHY_SHEET, validateMaterialHierarchySheet } from "./materialWorkbookHierarchy";
import { MATERIAL_TECHNICAL_FIELDS } from "../../../../shared/knowledge/knowledgeTechnicalSpecifications";
import type { Workbook, Worksheet } from "exceljs";
import {
  MATERIAL_WORKBOOK_TECHNICAL_COLUMNS,
  MATERIAL_WORKBOOK_INSTRUCTIONS_SHEET, MATERIAL_WORKBOOK_MATERIAL_SHEET,
  MATERIAL_WORKBOOK_MASTER_HEADERS, MATERIAL_WORKBOOK_MASTER_SHEET, MATERIAL_WORKBOOK_MAX_ROWS,
  MATERIAL_WORKBOOK_MAX_SPECIFICATION_ROWS, MATERIAL_WORKBOOK_ROW_ID_COLUMN, MATERIAL_WORKBOOK_SPECIFICATION_HEADERS,
  MATERIAL_WORKBOOK_SPECIFICATION_SHEET, type MaterialWorkbookIssue, type MaterialWorkbookNamedSpecification,
  type MaterialWorkbookRow, type MaterialWorkbookValues, type MaterialWorkbookSpecificationRow, type MaterialWorkbookSpecificationValue,
  type MaterialWorkbookTemplateReference
} from "../../../../shared/knowledge/materialConfigurationWorkbook";

const MAX_TEXT = 4000;
const MAX_JSON = 32767;
const SHEETS = [MATERIAL_WORKBOOK_MATERIAL_SHEET, MATERIAL_WORKBOOK_SPECIFICATION_SHEET,
  MATERIAL_WORKBOOK_MASTER_SHEET, MATERIAL_WORKBOOK_INSTRUCTIONS_SHEET] as const;
const LOCAL_ID = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/u;
const blank = (value: unknown) => value === null || value === undefined || value === "";
const normalize = (value: string) => value.normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase();
const LEGACY_PRODUCT_KEYS = new Set(["technical.productModel", "technical.productCode", "technical.datasheet"]);
const TECHNICAL_UNIT_EXAMPLES: Readonly<Record<string, string>> = {
  length: "mm", width: "mm", height: "mm", thickness: "mm", diameter: "mm",
  weight: "kg", technicalRating: "V", warrantyPeriod: "Years"
};
const TEMPLATE_TECHNICAL_FIELDS = MATERIAL_TECHNICAL_FIELDS
  .filter(field => !LEGACY_PRODUCT_KEYS.has(`technical.${field.key}`))
  .sort((left, right) => Number(right.kind === "measurement") - Number(left.kind === "measurement"));

export function validateMaterialWorkbookSheets(book: Workbook, extended: boolean, issues: MaterialWorkbookIssue[], allowHierarchy = false) {
  const names = new Set<string>();
  for (const sheet of book.worksheets) {
    if (allowHierarchy && sheet.name === HIERARCHY_SHEET) { validateMaterialHierarchySheet(sheet); continue; }
    const name = SHEETS.find(candidate => candidate === sheet.name);
    if (!name || sheet.state !== "visible" || names.has(name) ||
        (!extended && name !== MATERIAL_WORKBOOK_MATERIAL_SHEET)) {
      throw new Error(extended ? "Use only the visible worksheets in the Material Configuration template."
        : 'Use a workbook with one visible "Material Configuration" sheet.');
    }
    names.add(name);
    if (sheet.name === MATERIAL_WORKBOOK_MATERIAL_SHEET) continue;

    const child = sheet.name === MATERIAL_WORKBOOK_SPECIFICATION_SHEET;
    const headers = child ? MATERIAL_WORKBOOK_SPECIFICATION_HEADERS
      : sheet.name === MATERIAL_WORKBOOK_MASTER_SHEET ? MATERIAL_WORKBOOK_MASTER_HEADERS : null;
    const maximum = headers ? MATERIAL_WORKBOOK_MAX_SPECIFICATION_ROWS + 1 : 100;
    if (sheet.rowCount > maximum || sheet.columnCount > (headers?.length ?? 4)) {
      issues.push({ sheet: name, row: null, message: "This worksheet exceeds the supported row or column limit." });
      continue;
    }
    if (headers && headers.some((header, index) => sheet.getRow(1).getCell(index + 1).value !== header)) {
      issues.push({ sheet: name, row: 1, message: "Keep the worksheet headings unchanged." });
    }
    sheet.eachRow(row => row.eachCell(cell => {
      const value = cell.value;
      const validDate = child && cell.fullAddress.col === 3 && row.number > 1 && value instanceof Date && Number.isFinite(value.getTime());
      if (typeof value === "object" && value !== null && !validDate) {
        issues.push({ sheet: name, row: row.number, column: cell.address, message: "Use plain values. Formulas, links and unsupported cell types cannot be imported." });
      } else if (typeof value === "string" && value.length > ((child && cell.fullAddress.col === 3) ? MAX_JSON : (sheet.name === MATERIAL_WORKBOOK_MASTER_SHEET ? MAX_JSON : MAX_TEXT))) {
        issues.push({ sheet: name, row: row.number, column: cell.address, message: "Shorten this cell to fit the workbook size limits." });
      }
    }));
  }
}

export function recordMaterialWorkbookReference(refs: Map<string, number>, value: unknown, row: number, issues: MaterialWorkbookIssue[]) {
  if (blank(value)) return;
  if (typeof value !== "string" || !LOCAL_ID.test(value.trim())) {
    issues.push({ sheet: MATERIAL_WORKBOOK_MATERIAL_SHEET, row, column: MATERIAL_WORKBOOK_ROW_ID_COLUMN,
      message: "Enter a new unique workbook-local ID, for example M-001 (up to 64 letters, numbers, dots, hyphens or underscores)." });
    return;
  }
  const key = normalize(value);
  if (refs.has(key)) {
    issues.push({ sheet: MATERIAL_WORKBOOK_MATERIAL_SHEET, row, column: MATERIAL_WORKBOOK_ROW_ID_COLUMN,
      message: "Use each Material Row ID only once in this workbook; choose a new ID for each added material." });
    return;
  }
  refs.set(key, row);
}

/** Reserve explicit references first so generated IDs cannot take a later row's link. */
export function assignMaterialWorkbookReferences(rows: readonly MaterialWorkbookRow[], supplied: ReadonlyMap<string, number>) {
  const refs = new Map(supplied);
  const referencedRows = new Set(refs.values());
  let sequence = 1;
  for (const row of rows) {
    if (referencedRows.has(row.row)) continue;
    let reference: string;
    do { reference = normalize(materialWorkbookRowReference(sequence++)); } while (refs.has(reference));
    refs.set(reference, row.row);
  }
  return refs;
}

function readChildValue(value: unknown): MaterialWorkbookSpecificationValue | undefined {
  if (value instanceof Date && Number.isFinite(value.getTime())) return value.toISOString().slice(0, 10);
  if (typeof value === "boolean") return value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value !== "string" || !value.trim()) return undefined;
  if (value.length <= MAX_TEXT || !value.trimStart().startsWith("[")) return value.trim();
  try {
    const parsed: unknown = JSON.parse(value);
    if (Array.isArray(parsed) && parsed.length <= 50 &&
      parsed.every(entry => typeof entry === "string" && entry.trim().length > 0 && entry.length <= MAX_TEXT)) {
      return parsed.map(entry => entry.trim());
    }
  } catch {
    // A bracketed value may still be ordinary Text. Its published specification validates that interpretation.
  }
  return value.trim();
}

export function attachMaterialWorkbookSpecifications<T extends MaterialWorkbookRow>(
  rows: T[], sheet: Worksheet | undefined, refs: Map<string, number>, issues: MaterialWorkbookIssue[]
): T[] {
  const references = assignMaterialWorkbookReferences(rows, refs);
  if (!sheet) return rows;
  const parsed = new Map<number, MaterialWorkbookSpecificationRow[]>();
  const eligible = new Set(rows.map(row => row.row));
  const seen = new Set<string>();
  sheet.eachRow(row => {
    if (row.number <= 1) return;
    const [reference, name, input, unitCell, brandCell, productCell] =
      MATERIAL_WORKBOOK_SPECIFICATION_HEADERS.map((_, index) => row.getCell(index + 1).value);
    if (blank(input)) return; // Blank template entries and omitted updates do not change saved values.
    const materialRow = typeof reference === "string" && refs.has(normalize(reference)) ? references.get(normalize(reference)) : undefined;
    const issue = (column: string, message: string) => issues.push({
      sheet: MATERIAL_WORKBOOK_SPECIFICATION_SHEET, row: row.number, materialRow, column, message
    });
    if (materialRow === undefined || !eligible.has(materialRow)) {
      issue(MATERIAL_WORKBOOK_ROW_ID_COLUMN, "Use a Material Row ID from a filled material row in this workbook, not a saved database ID.");
      return;
    }
    if (typeof name !== "string" || !name.trim() || name.length > 200) {
      issue("Specification", "Enter a configured specification label or key.");
      return;
    }
    const optionalText = (column: string, value: unknown) => {
      if (blank(value)) return undefined;
      if (typeof value === "string" && value.trim().length <= 200 && value.trim()) return value.trim();
      issue(column, "Enter a configured name or code.");
      return undefined;
    };
    const unit = optionalText("Unit", unitCell);
    const brand = optionalText("Brand", brandCell);
    const productCode = optionalText("Product Code", productCell);
    if (productCode && !brand) {
      issue("Brand", "Enter the Brand when specifying a Product Code.");
      return;
    }
    const value = readChildValue(input);
    if (value === undefined || (typeof value === "string" && value.length > MAX_TEXT)) {
      issue("Value", "Enter a text, number, Yes/No, ISO date or JSON list that fits this specification.");
      return;
    }
    const key = JSON.stringify([materialRow, normalize(name), brand && normalize(brand)]);
    if (seen.has(key)) {
      issue("Specification", "Enter each specification once for the material or brand.");
      return;
    }
    seen.add(key);
    const child = { row: row.number, specification: name.trim(), value, unit, brand, productCode };
    const entries = parsed.get(materialRow);
    if (entries) entries.push(child);
    else parsed.set(materialRow, [child]);
  });
  return rows.map(row => {
    const specificationRows = [...(parsed.get(row.row) ?? [])];
    for (const column of row.specificationRows ?? []) {
      const field = MATERIAL_WORKBOOK_TECHNICAL_COLUMNS.find(field => column.specification === `technical.${field.key}`)!;
      const duplicates = specificationRows.filter(child =>
        child.specification === column.specification);
      if (duplicates.length) {
        if (duplicates.some(child => !equivalentTechnicalValue(column, child, "unitLabel" in field))) {
          issues.push({ sheet: MATERIAL_WORKBOOK_MATERIAL_SHEET, row: row.row, column: field.label,
            message: "This technical column conflicts with a linked specification value. Keep one value or make both equivalent." });
        } else if (duplicates.every(child => child.brand)) {
          // Keep the broad value for other selected brands; the backend merges equivalent scoped values.
          specificationRows.push(column);
        }
      } else specificationRows.push(column);
    }
    return specificationRows.length ? { ...row, specificationRows } : row;
  });
}

function addReferenceSheet(book: Workbook, name: string, headers: readonly string[]) {
  const sheet = book.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.getRow(1).values = [...headers];
  sheet.getRow(1).font = { bold: true };
  headers.forEach((header, index) => { sheet.getColumn(index + 1).width = Math.max(19, header.length + 3); });
  return sheet;
}

export function addMaterialWorkbookReferenceSheets(book: Workbook, references: readonly MaterialWorkbookTemplateReference[], template = false) {
  const specifications = addReferenceSheet(book, MATERIAL_WORKBOOK_SPECIFICATION_SHEET, MATERIAL_WORKBOOK_SPECIFICATION_HEADERS);
  const master = addReferenceSheet(book, MATERIAL_WORKBOOK_MASTER_SHEET, MATERIAL_WORKBOOK_MASTER_HEADERS);
  const fixed: MaterialWorkbookTemplateReference[] = (template ? TEMPLATE_TECHNICAL_FIELDS : MATERIAL_TECHNICAL_FIELDS)
    .filter(field => !references.some(reference => reference.key === `technical.${field.key}`))
    .map(field => ({ key: `technical.${field.key}`, label: field.label, scope: "brand",
      materialType: "All material types", group: "Technical Specifications", required: false,
      format: field.kind === "measurement" ? "Number and unit" : field.kind === "file" ? "PDF attachment reference" : "Text",
      unit: template && field.kind === "measurement" ? `e.g. ${TECHNICAL_UNIT_EXAMPLES[field.key]}` : undefined }));
  const supplied = template ? references.filter(reference => !LEGACY_PRODUCT_KEYS.has(reference.key)) : references;
  const unique = new Map([...supplied, ...fixed].map(reference => [JSON.stringify([
    reference.materialCategory, reference.materialType, reference.version, reference.key
  ]), reference]));
  if (unique.size > MATERIAL_WORKBOOK_MAX_SPECIFICATION_ROWS) {
    throw new Error("The specification reference exceeds 5000 rows. Select fewer material types.");
  }
  for (const reference of unique.values()) {
    master.addRow([reference.materialCategory, reference.materialType, reference.version, reference.group, reference.key,
      reference.label, reference.scope === "brand" ? "Brand or product" : "Material", reference.format,
      (reference.allowedValues ?? []).join(", ") + (reference.allowCustomValues ? " (custom values allowed)" : ""), reference.unit, reference.required ? "Yes" : "No"]);
  }
  const instructions = addReferenceSheet(book, MATERIAL_WORKBOOK_INSTRUCTIONS_SHEET, ["Topic", "Instructions"]);
  instructions.getColumn(2).width = 105;
  instructions.getColumn(2).alignment = { vertical: "top", wrapText: true };
  for (const row of [
    ["Main Line workbook", "Open the destination Main Line before previewing. Keep the original metadata and leave the hierarchy to the current Main Line."],
    ["Catalogue workbook", "Choose Main Basket, then Sub Basket, then Main Line from linked lists. Reselect children after changing a parent. Existing direct Main Lines retain a blank Sub Basket."],
    ["Master selections", "Use existing names or enter new Material Category, Material Type, Brand, Material Name, Material Unit and Pack Unit names. Preview lists new masters; they are created only on Apply. A Material Type name can be reused in different categories. Types belong to the entered category and material names to that category/type."],
    ["Material Row ID", "Leave id and Material Row ID blank for ordinary additions; IDs are generated automatically. Explicit add ignores a copied saved id. For linked specification rows, use the same unique Material Row ID on the material and its specifications. Keep saved IDs unchanged for updates."],
    ["Material Specifications", "Fill a prepared material row and its linked specification Values. To add another material, copy the matching material and specification rows, then assign them the same unused Material Row ID. Leave unused Values blank. Use a JSON list for multiple choices."],
    ["Technical fields", "Fill Length through Material Composition in the main Material Configuration sheet. Each measurement needs its named unit column. Blank cells preserve saved values. Use Material Specifications for additional type fields or distinct brand/product values; conflicting duplicate values are rejected."],
    ["Brand or product specification", "Enter Brand and optional Product Code for a brand-scoped field, for example M-001, Finish, Satin, blank unit, Example Brand, SKU-10."],
    ["Specification Master", "Review all applicable fields, formats, units and choices for your material type. Copy its field label or key into Material Specifications. This reference does not change the catalogue; blank optional Values preserve saved values."],
    ...(!template ? [
      ["Product Code", "The Product Code column selects an existing brand/product. To set the technical Product Code field, enter technical.productCode in Specification and the new code in Value. Do not change the selector to enter a specification value."],
      ["Technical Datasheet", "Value contains the opaque reference of an already uploaded PDF. The cell note shows its filename when available. Upload a new PDF through the material form first, then export again. Do not enter file paths or URLs."]
    ] : []),
    ["Units", "Material Unit measures the contents. Pack Unit names the container. Pack Quantity is a positive decimal number of Material Units in one pack, such as 12.5. Select Material Unit for new or changed quantities."],
    ["Verification roles", "Use Yes or No and enter the selected roles for each enabled stage, such as Procurement, Project Manager."],
    ["Updates", "Edit the original exported row to update. Blank cells keep saved values, including saved product details and legacy lead time. Keep technical metadata unchanged."],
    ["Lead Time Days", "Enter a whole number of days. Blank updates preserve saved lead time."],
    ["Preview and apply", "Preview changes, check sheet and row details, and download the error report if needed. Correct errors before applying."],
    ["Import limits", "Up to " + MATERIAL_WORKBOOK_MAX_ROWS + " material rows after brand expansion and " + MATERIAL_WORKBOOK_MAX_SPECIFICATION_ROWS + " technical rows. Split larger imports."],
    ["Layout", "Keep worksheet names and headers intact. Older supported workbooks may omit the new sheets."]
  ]) {
    instructions.addRow(row).height = 38;
  }
  return specifications;
}

export function addMaterialWorkbookTemplateSpecifications(
  sheet: Worksheet, id: string, references: readonly MaterialWorkbookTemplateReference[]
) {
  const fixed: MaterialWorkbookNamedSpecification[] = [];
  const fixedKeys = new Set(TEMPLATE_TECHNICAL_FIELDS.map(field => `technical.${field.key}`));
  const additional = [...new Map(references
    .filter(field => field.key && !fixedKeys.has(field.key) && !LEGACY_PRODUCT_KEYS.has(field.key))
    .map(field => [field.key, field])).values()];
  const index = sheet.rowCount + 1;
  addMaterialWorkbookSpecificationRows(sheet, id, [
    ...fixed, ...additional.map(field => ({ specification: field.key, value: "", unit: field.unit }))
  ]);
  for (const [offset, field] of additional.entries()) {
    const notes = [`${field.label}. Keep this field key unchanged.`, field.required ? "Required." : "Optional."];
    if (field.scope === "brand") notes.push("Enter the Brand for this value.");
    if (field.allowedValues?.length) notes.push(`Choices: ${field.allowedValues.join(", ")}.`);
    if (field.allowCustomValues) notes.push("Custom values are allowed.");
    sheet.getRow(index + fixed.length + offset).getCell(2).note = notes.join(" ");
  }
}

/** Complete fixed fields without replacing saved dynamic fields or brand selectors. */
export function materialWorkbookTechnicalEntries(
  entries: readonly MaterialWorkbookNamedSpecification[], source?: MaterialWorkbookValues
): readonly MaterialWorkbookNamedSpecification[] {
  const fixedKeys = new Set<string>(MATERIAL_TECHNICAL_FIELDS.map(field => `technical.${field.key}`));
  const selectors = new Map<string, { brand?: string; productCode?: string }>();
  for (const entry of entries) {
    if (fixedKeys.has(entry.specification)) {
      selectors.set(JSON.stringify([entry.brand, entry.productCode]), { brand: entry.brand, productCode: entry.productCode });
    }
  }
  if (!selectors.size) {
    for (const [brand, details] of Object.entries(source?.brandProducts ?? {})) {
      const selector = { brand, productCode: details.product?.code };
      selectors.set(JSON.stringify([brand, selector.productCode]), selector);
    }
    if (!selectors.size) {
      const brand = source?.brandName;
      const selector = { brand, productCode: brand ? source?.details?.product?.code : undefined };
      selectors.set(JSON.stringify([selector.brand, selector.productCode]), selector);
    }
  }
  const result = [...entries];
  for (const selector of selectors.values()) {
    for (const field of MATERIAL_TECHNICAL_FIELDS) {
      const specification = `technical.${field.key}`;
      if (!entries.some(entry => entry.specification === specification && entry.brand === selector.brand && entry.productCode === selector.productCode)) {
        result.push({ specification, value: "", ...selector });
      }
    }
  }
  return result;
}

export function addMaterialWorkbookSpecificationRows(sheet: Worksheet, id: string, entries: readonly MaterialWorkbookNamedSpecification[]) {
  if (sheet.rowCount - 1 + entries.length > MATERIAL_WORKBOOK_MAX_SPECIFICATION_ROWS) {
    throw new Error("The saved specifications exceed 5000 rows. Export fewer materials or use a template for a smaller update.");
  }
  for (const entry of entries) {
    const row = sheet.addRow([id, entry.specification, Array.isArray(entry.value) ? JSON.stringify(entry.value) : entry.value,
      entry.unit, entry.brand, entry.productCode]);
    const field = MATERIAL_TECHNICAL_FIELDS.find(field => `technical.${field.key}` === entry.specification);
    if (field) {
      row.getCell(2).note = field.label + ". Keep this field key unchanged.";
      if (field.kind === "measurement") row.getCell(4).note = "Enter the unit for " + field.label + ", as in the material form.";
    }
    if (entry.attachmentFilename) row.getCell(3).note = "Saved PDF: " + entry.attachmentFilename;
  }
}

export function materialWorkbookRowReference(index: number) {
  return "M-" + String(index).padStart(3, "0");
}


function equivalentTechnicalValue(a: MaterialWorkbookNamedSpecification, b: MaterialWorkbookNamedSpecification, measurement: boolean) {
  return measurement
    ? Number.isFinite(Number(a.value)) && Number(a.value) === Number(b.value) && a.unit?.trim() === b.unit?.trim()
    : a.value === b.value;
}

/** Main-sheet columns share the existing technical row contract and backend validation. */
export function readMaterialTechnicalColumns(cells: readonly unknown[], row: number, issues: MaterialWorkbookIssue[]) {
  const entries: MaterialWorkbookSpecificationRow[] = [];
  let index = 0;
  for (const field of MATERIAL_WORKBOOK_TECHNICAL_COLUMNS) {
    const input = cells[index++];
    const unitInput = "unitLabel" in field ? cells[index++] : undefined;
    const value = readChildValue(input);
    const unit = typeof unitInput === "string" ? unitInput.trim() : undefined;
    if (blank(input) && blank(unitInput)) continue;
    if (typeof value !== "string" || ("unitLabel" in field
      ? (!unit || unit.length > 80 || !/^(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/u.test(value) || !Number.isFinite(Number(value)))
      : value.length > 240)) {
      issues.push({ sheet: MATERIAL_WORKBOOK_MATERIAL_SHEET, row, column: field.label,
        message: "unitLabel" in field ? "Enter a finite number of zero or greater and its unit together." : "Enter a text value." });
      continue;
    }
    entries.push({ row, source: "material_column", specification: `technical.${field.key}`, value, ...(unit && { unit }) });
  }
  return entries;
}

export function exportMaterialTechnicalColumns(item: MaterialWorkbookValues & { specifications?: readonly MaterialWorkbookNamedSpecification[] }) {
  const entries = item.specifications ?? [];
  const moved = new Set<string>();
  const cells: (string | boolean | string[] | undefined)[] = [];
  const brands = item.brandName?.split(",").map(brand => normalize(brand)) ?? Object.keys(item.brandProducts ?? {}).map(normalize);
  for (const field of MATERIAL_WORKBOOK_TECHNICAL_COLUMNS) {
    const candidates = entries.filter(entry => entry.specification === `technical.${field.key}` && entry.value !== "");
    const candidate = candidates[0];
    const safe = candidate && brands.length <= 1 && new Set(candidates.map(entry => JSON.stringify([entry.brand, entry.productCode]))).size === 1 && candidates.every(entry =>
      (!entry.brand || brands.includes(normalize(entry.brand))) && equivalentTechnicalValue(candidate, entry, "unitLabel" in field));
    if (safe) moved.add(`technical.${field.key}`);
    cells.push(safe ? candidate.value : undefined);
    if ("unitLabel" in field) cells.push(safe ? candidate.unit : undefined);
  }
  return { cells, moved, remaining: entries.filter(entry => !moved.has(entry.specification)) };
}
