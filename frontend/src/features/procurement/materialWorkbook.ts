import { addMaterialHierarchy } from "./materialWorkbookHierarchy";
import { z } from "zod";
import {
  MATERIAL_WORKBOOK_EXTENDED_HEADERS,
  MATERIAL_WORKBOOK_TECHNICAL_HEADERS,
  MATERIAL_WORKBOOK_FIELDS,
  MATERIAL_WORKBOOK_HEADER_ROW,
  MATERIAL_WORKBOOK_MAX_COMMAND_BYTES,
  MATERIAL_WORKBOOK_MAX_ROWS,
  MATERIAL_WORKBOOK_MATERIAL_SHEET,
  MATERIAL_WORKBOOK_ROW_ID_COLUMN,
  MATERIAL_WORKBOOK_SPECIFICATION_SHEET,
  type MaterialCatalogueCommand,
  type MaterialCatalogueExport,
  type MaterialCatalogueRow,
  type MaterialWorkbookCommand,
  type MaterialWorkbookExport,
  type MaterialWorkbookIssue,
  type MaterialWorkbookRow,
  type MaterialWorkbookTemplateType,
  type MaterialWorkbookValues
} from "../../../../shared/knowledge/materialConfigurationWorkbook";
import {
  MATERIAL_VERIFICATION_ROLES, MATERIAL_VERIFICATION_ROLE_LABELS,
  type MaterialVerificationRole
} from "../../../../shared/knowledge/materialDetails";
import {
  addMaterialWorkbookReferenceSheets, addMaterialWorkbookSpecificationRows, addMaterialWorkbookTemplateSpecifications, attachMaterialWorkbookSpecifications,
  readMaterialTechnicalColumns, exportMaterialTechnicalColumns,
  materialWorkbookRowReference, materialWorkbookTechnicalEntries, recordMaterialWorkbookReference, validateMaterialWorkbookSheets
} from "./materialWorkbookSheets";
import { inspectWorkbookArchive, VENDOR_INDUCTION_WORKBOOK_MAX_BYTES, VENDOR_INDUCTION_WORKBOOK_MIME } from "../../../../shared/knowledge/vendorInductionWorkbook";

const SHEET_NAME = MATERIAL_WORKBOOK_MATERIAL_SHEET;
const FORMAT = "Lisno Material Configuration v1";
const HEADER_ROW = MATERIAL_WORKBOOK_HEADER_ROW;
const MAX_CELL_LENGTH = 4_000;
const MAX_SPECIFICATION_CELL_LENGTH = 32_767;
const MAX_RELATIONSHIPS_BYTES = 256 * 1024;
const LEGACY_HEADERS = ["operation", "id", ...MATERIAL_WORKBOOK_FIELDS, "clearFields"];
const HEADERS = LEGACY_HEADERS.map(header => {
  switch (header) {
    case "brandId": return "Brand";
    case "materialTypeId": return "Material Type";
    case "specification": return "Specification";
    default: return header;
  }
});
const CLEARABLE_FIELDS = new Set(["verificationBeforeDelivery", "verificationAfterDelivery", "leadTime", "stockCheckRequired", "packQuantity"]);
const CATALOGUE_FORMAT = "Lisno Material Catalogue v1";
const CATALOGUE_COLUMNS = ["Main Basket", "Sub Basket", "Main Line", "Revision ID", "Expected version"];
const CATALOGUE_HEADERS = [...CATALOGUE_COLUMNS, ...HEADERS];
const LEGACY_CATALOGUE_HEADERS = [...CATALOGUE_COLUMNS, ...LEGACY_HEADERS];
const NAMED_FORMAT = "Lisno Material Configuration v2";
const NAMED_CATALOGUE_FORMAT = "Lisno Material Catalogue v2";
const EXTENDED_FORMAT = "Lisno Material Configuration v3";
const EXTENDED_CATALOGUE_FORMAT = "Lisno Material Catalogue v3";
const SHEETS_FORMAT = "Lisno Material Configuration v4";
const SHEETS_CATALOGUE_FORMAT = "Lisno Material Catalogue v4";
const EXTENDED_HEADERS = [...HEADERS, ...MATERIAL_WORKBOOK_EXTENDED_HEADERS];
const EXTENDED_CATALOGUE_HEADERS = [...CATALOGUE_COLUMNS, ...EXTENDED_HEADERS];
const SHEETS_HEADERS = [...EXTENDED_HEADERS, MATERIAL_WORKBOOK_ROW_ID_COLUMN];
const SHEETS_CATALOGUE_HEADERS = [...EXTENDED_CATALOGUE_HEADERS, MATERIAL_WORKBOOK_ROW_ID_COLUMN];
const COLUMNS_FORMAT = "Lisno Material Configuration v5";
const COLUMNS_CATALOGUE_FORMAT = "Lisno Material Catalogue v5";
const COLUMNS_HEADERS = [...EXTENDED_HEADERS, ...MATERIAL_WORKBOOK_TECHNICAL_HEADERS, MATERIAL_WORKBOOK_ROW_ID_COLUMN];
const COLUMNS_CATALOGUE_HEADERS = [...CATALOGUE_COLUMNS, ...COLUMNS_HEADERS];
const SIMPLE_FORMAT = "Lisno Material Configuration v6";
const SIMPLE_CATALOGUE_FORMAT = "Lisno Material Catalogue v6";
const OMITTED_HEADERS = new Set(["leadTime", "Specification", "clearFields", "Brand Products"]);
const SIMPLE_BASE_HEADERS = EXTENDED_HEADERS.filter(header => !OMITTED_HEADERS.has(header))
  .map(header => header === "packQuantity" ? "Pack Quantity" : header);
const SIMPLE_HEADERS = [...SIMPLE_BASE_HEADERS, ...MATERIAL_WORKBOOK_TECHNICAL_HEADERS, MATERIAL_WORKBOOK_ROW_ID_COLUMN];
const SIMPLE_CATALOGUE_HEADERS = [...CATALOGUE_COLUMNS, ...SIMPLE_HEADERS];
const TEMPLATE_CONTEXT_HEADERS = new Set(["Material Category", "Material Type", MATERIAL_WORKBOOK_ROW_ID_COLUMN]);
const RETIRED_HEADERS = ["Commercial Details", "Quality Requirements", "Delivery Details"];
const JSON_HEADERS = new Set(["specification", "Specification", "Brand Products", ...RETIRED_HEADERS]);
const optionName = z.string().trim().min(1).max(200);
const id = z.string().trim().max(160).regex(/^[A-Za-z0-9][A-Za-z0-9_.:-]*$/u);
const text = z.string().trim().min(1).max(MAX_CELL_LENGTH);
const yesNo = z.preprocess(input => {
  if (typeof input !== "string") return input;
  if (/^(yes|true)$/iu.test(input)) return true;
  if (/^(no|false)$/iu.test(input)) return false;
  return input;
}, z.boolean());
const json = <Value,>(schema: z.ZodType<Value>) => z.preprocess(input => {
  if (typeof input !== "string") return input;
  try { return JSON.parse(input) as unknown; } catch { return input; }
}, schema);

const fields = {
  description: text,
  brandId: id,
  materialTypeId: id,
  packSize: text,
  minimumOrderQuantity: z.preprocess(input => typeof input === "string" && /^\d+$/u.test(input) ? Number(input) : input, z.number().int().positive()),
  verificationBeforeDelivery: yesNo,
  verificationAfterDelivery: yesNo,
  leadTime: z.enum(["under_1_day", "under_3_days", "under_7_days", "15_days"]),
  stockCheckRequired: yesNo,
  packQuantity: json(z.strictObject({ quantity: z.string().regex(/^\d+(\.\d+)?$/u), unit: text })),
  specification: json(z.strictObject({ definitionId: id, values: z.record(id, z.union([z.string().max(MAX_CELL_LENGTH), z.boolean()])) }))
} satisfies Record<(typeof MATERIAL_WORKBOOK_FIELDS)[number], z.ZodType>;
const labelsSchema = z.record(optionName, z.union([text, z.boolean(), z.array(text).max(50)]))
  .refine(values => Object.keys(values).length <= 50);

const productSchema = z.strictObject({
  code: text.optional(), model: text.optional(),
  sizes: z.array(text).max(50).optional(), finishes: z.array(text).max(50).optional(), variants: z.array(text).max(50).optional(),
  catalogueId: id.optional(), datasheetId: id.optional(), warrantyMonths: z.number().int().min(1).max(1200).optional()
});
const brandProductsSchema = z.record(optionName, z.strictObject({
  product: productSchema.optional(), specificationByLabel: labelsSchema.optional()
})).refine(value => Object.keys(value).length > 0 && Object.keys(value).length <= MATERIAL_WORKBOOK_MAX_ROWS);
const leadTimeDays = z.preprocess(
  input => typeof input === "string" && /^\d+$/u.test(input) ? Number(input) : input,
  z.number().int().min(0).max(3650)
);
const normalizeRole = (value: string) => value.normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase();
const roleList = z.string().transform((input, ctx): MaterialVerificationRole[] => {
  const configuredRoles = input.split(",").map(part => {
    const normalized = normalizeRole(part);
    return MATERIAL_VERIFICATION_ROLES.find(role => role === normalized || normalizeRole(MATERIAL_VERIFICATION_ROLE_LABELS[role]) === normalized);
  });
  const roles = configuredRoles.filter((role): role is MaterialVerificationRole => role !== undefined);
  if (roles.length !== configuredRoles.length || new Set(roles).size !== roles.length) {
    ctx.addIssue({ code: "custom", message: "Use distinct configured verification role names or codes." });
  }
  return roles;
});

const namedFields = {
  brandId: { name: "brandName", label: "Brand", schema: optionName },
  materialTypeId: { name: "materialTypeName", label: "Material Type", schema: optionName },
  specification: { name: "specificationByLabel", label: "Specification", schema: json(labelsSchema) }
} as const;

const extendedFields = {
  "Material Name": { key: "materialName", schema: optionName },
  "Material Category": { key: "materialCategoryName", schema: optionName },
  "Material Unit": { key: "materialUnitName", schema: optionName },
  "Pack Unit": { key: "packUnitName", schema: optionName },
  "Before Delivery Responsible Roles": { key: "beforeDeliveryResponsibleRoles", schema: roleList },
  "After Delivery Responsible Roles": { key: "afterDeliveryResponsibleRoles", schema: roleList },
  "Brand Products": { key: "brandProducts", schema: json(brandProductsSchema) }
} as const;

const extendedDetails = {
  "Material Code": { key: "sku", schema: optionName },
  "Material Image Reference": { key: "imageId", schema: id },
  "Lead Time Days": { key: "leadTimeDays", schema: leadTimeDays }
} as const;

interface ParsedWorkbook {
  readonly mainLineId: string;
  readonly command: MaterialWorkbookCommand;
}
export interface MaterialWorkbookResult<T = ParsedWorkbook> {
  readonly workbook: T | null;
  readonly issues: readonly MaterialWorkbookIssue[];
}

const failure = (message: string): MaterialWorkbookResult<never> => ({ workbook: null, issues: [{ row: null, message }] });
const blank = (value: unknown) => value === null || value === undefined || value === "";

function isUnusedTemplateRow(cells: readonly unknown[], headers: readonly string[]) {
  return !blank(cells.at(-1)) && cells.every((value, index) => blank(value) || TEMPLATE_CONTEXT_HEADERS.has(headers[index]!));
}

async function verifyArchive(buffer: ArrayBuffer): Promise<void> {
  const entries: Parameters<NonNullable<Parameters<typeof inspectWorkbookArchive>[1]>>[0][] = [];
  inspectWorkbookArchive(buffer, entry => entries.push(entry));
  for (const { name, compressed, method, expandedBytes } of entries) {
    const relationships = name.endsWith(".rels");
    if (relationships && expandedBytes > MAX_RELATIONSHIPS_BYTES) throw new Error("Workbook relationships exceed the supported size.");
    const source = new ReadableStream<Uint8Array<ArrayBuffer>>({
      start(controller) {
        controller.enqueue(compressed);
        controller.close();
      }
    });
    const stream = method === 8 ? source.pipeThrough(new DecompressionStream("deflate-raw")) : source;
    const reader = stream.getReader();
    const decoder = relationships ? new TextDecoder("utf-8", { fatal: true }) : null;
    let consumed = 0;
    let xml = "";
    try {
      for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
        consumed += chunk.value.byteLength;
        if (consumed > expandedBytes) throw new Error("The workbook archive exceeds its declared size.");
        if (decoder) xml += decoder.decode(chunk.value, { stream: true });
      }
      if (consumed !== expandedBytes) throw new Error("The workbook archive is incomplete.");
    } finally {
      await reader.cancel();
    }
    if (decoder) {
      xml += decoder.decode();
      const targetModes = xml.matchAll(/\bTargetMode\s*=\s*(["'])(.*?)\1/giu);
      if (/<!DOCTYPE|<!ENTITY/iu.test(xml) || Array.from(targetModes).some(mode => mode[2] !== "Internal")) {
        throw new Error("Remove external links before importing.");
      }
    }
  }
}

function parseValues(cells: readonly unknown[], row: number, issues: MaterialWorkbookIssue[], named: boolean, extended: boolean, simple = false): MaterialWorkbookValues {
  if (simple) {
    const legacyCells = EXTENDED_HEADERS.map(header => OMITTED_HEADERS.has(header) || header === "packQuantity"
      ? undefined : cells[SIMPLE_BASE_HEADERS.indexOf(header)]);
    const values = parseValues(legacyCells, row, issues, true, true);
    const quantity = cells[SIMPLE_BASE_HEADERS.indexOf("Pack Quantity")];
    if (!blank(quantity)) {
      const amount = String(quantity).trim();
      if (!/^\d+(\.\d+)?$/u.test(amount) || !Number.isFinite(Number(amount)) || Number(amount) <= 0) {
        issues.push({ row, column: "Pack Quantity", message: "Enter a positive decimal quantity, such as 12.5." });
      } else values.packQuantityAmount = amount;
      if (rowOperation(cells, named) === "add" && !values.materialUnitName) issues.push({ row, column: "Material Unit", message: "Enter the Material Unit used by Pack Quantity." });
    }
    return values;
  }
  const values: MaterialWorkbookValues = {};
  const clearCell = cells[HEADERS.length - 1];
  const clearNames = new Set(typeof clearCell === "string" ? clearCell.split(",").map(name => name.trim()).filter(Boolean) : []);
  if (!blank(clearCell) && typeof clearCell !== "string") {
    issues.push({ row, column: "clearFields", message: "Enter a comma-separated list of field names." });
  }
  for (const name of clearNames) {
    if (!CLEARABLE_FIELDS.has(name)) issues.push({ row, column: "clearFields", message: `Field ${name} cannot be cleared.` });
  }
  for (const [index, field] of MATERIAL_WORKBOOK_FIELDS.entries()) {
    const value = cells[index + 2];
    if (clearNames.has(field) && CLEARABLE_FIELDS.has(field)) {
      if (blank(value)) Object.assign(values, { [field]: null });
      else issues.push({ row, column: field, message: "Provide a value or clear the field." });
    } else if (!blank(value)) {
      const definition = named && field in namedFields ? namedFields[field as keyof typeof namedFields] : undefined;
      const parsed = (definition?.schema ?? fields[field]).safeParse(typeof value === "string" ? value.trim() : value);
      if (parsed.success) Object.assign(values, { [definition?.name ?? field]: parsed.data });
      else if (named && field === "specification" && fields.specification.safeParse(value).success) {
        const technical = fields.specification.parse(value);
        values.specification = technical;
      } else issues.push({ row, column: definition?.label ?? field, message: "Enter a valid value for this field." });
    }
  }
  if (extended) {
    for (const [index, column] of MATERIAL_WORKBOOK_EXTENDED_HEADERS.entries()) {
      const value = cells[HEADERS.length + index];
      if (blank(value)) continue;
      const input = typeof value === "string" ? value.trim() : value;
      if (column in extendedFields) {
        const { key, schema } = extendedFields[column as keyof typeof extendedFields];
        const parsed = schema.safeParse(input);
        if (parsed.success) Object.assign(values, { [key]: parsed.data });
        else issues.push({ row, column, message: parsed.error.issues[0]?.message ?? "Enter a valid value for this field." });
      } else {
        const { key, schema } = extendedDetails[column as keyof typeof extendedDetails];
        const parsed = schema.safeParse(input);
        if (parsed.success) values.details = { ...values.details, [key]: parsed.data };
        else issues.push({ row, column, message: "Enter a valid value for this field." });
      }
    }
  }
  return values;
}

function rowOperation(cells: readonly unknown[], named: boolean) {
  if (named && blank(cells[0])) return blank(cells[1]) ? "add" : "update";
  return typeof cells[0] === "string" ? cells[0].trim().toLowerCase() : "";
}

async function readMaterialSheet(buffer: ArrayBuffer, catalogue: boolean) {
  await verifyArchive(buffer);
  const { default: { Workbook } } = await import("exceljs");
  const book = new Workbook();
  await book.xlsx.load(buffer);
  const sheet = book.getWorksheet(SHEET_NAME);
  if (!sheet || sheet.state !== "visible") throw new Error('Use a workbook with one visible "Material Configuration" sheet.');
  const format = sheet.getCell("A1").value;
  const simple = format === (catalogue ? SIMPLE_CATALOGUE_FORMAT : SIMPLE_FORMAT);
  const technicalColumns = simple || format === (catalogue ? COLUMNS_CATALOGUE_FORMAT : COLUMNS_FORMAT);
  const multiSheet = technicalColumns || format === (catalogue ? SHEETS_CATALOGUE_FORMAT : SHEETS_FORMAT);
  if (!multiSheet && book.worksheets.length !== 1) throw new Error('Use a workbook with one visible "Material Configuration" sheet.');
  const extended = multiSheet || format === (catalogue ? EXTENDED_CATALOGUE_FORMAT : EXTENDED_FORMAT);
  const named = extended || format === (catalogue ? NAMED_CATALOGUE_FORMAT : NAMED_FORMAT);
  const currentHeaders = catalogue
    ? (simple ? SIMPLE_CATALOGUE_HEADERS : technicalColumns ? COLUMNS_CATALOGUE_HEADERS : multiSheet ? SHEETS_CATALOGUE_HEADERS : extended ? EXTENDED_CATALOGUE_HEADERS : named ? CATALOGUE_HEADERS : LEGACY_CATALOGUE_HEADERS)
    : (simple ? SIMPLE_HEADERS : technicalColumns ? COLUMNS_HEADERS : multiSheet ? SHEETS_HEADERS : extended ? EXTENDED_HEADERS : named ? HEADERS : LEGACY_HEADERS);
  const headerValues = sheet.getRow(HEADER_ROW).values;
  const legacyTail = !multiSheet && extended && Array.isArray(headerValues) && RETIRED_HEADERS.every((label, index) =>
    headerValues[currentHeaders.length + index + 1] === label);
  const headers = legacyTail ? [...currentHeaders, ...RETIRED_HEADERS] : currentHeaders;
  const dataRows = sheet.rowCount - HEADER_ROW;
  const maximumSheetRows = multiSheet ? 2 * MATERIAL_WORKBOOK_MAX_ROWS : MATERIAL_WORKBOOK_MAX_ROWS;
  const invalidSize = () => new Error(`Use the template columns and up to ${MATERIAL_WORKBOOK_MAX_ROWS} material rows per import.`);
  if (dataRows > maximumSheetRows || sheet.columnCount > headers.length) throw invalidSize();
  let filledRows = dataRows;
  if (multiSheet && dataRows > MATERIAL_WORKBOOK_MAX_ROWS) {
    for (let row = HEADER_ROW + 1; row <= sheet.rowCount; row++) {
      const cells = headers.map((_, index) => sheet.getRow(row).getCell(index + 1).value);
      if (isUnusedTemplateRow(cells, headers)) filledRows--;
    }
  }
  if (filledRows > MATERIAL_WORKBOOK_MAX_ROWS || dataRows - filledRows > MATERIAL_WORKBOOK_MAX_ROWS) {
    throw invalidSize();
  }
  const issues: MaterialWorkbookIssue[] = [];
  validateMaterialWorkbookSheets(book, multiSheet, issues, catalogue && technicalColumns);
  sheet.eachRow(row => row.eachCell(cell => {
    const value = cell.value;
    if (row.number < HEADER_ROW && (cell.fullAddress.col > 2 || (row.number === 1 && cell.fullAddress.col > 1) || (catalogue && row.number > 1))) {
      issues.push({ row: row.number, column: cell.address, message: "Keep the template metadata rows unchanged." });
    } else if (typeof value === "object" && value !== null) {
      issues.push({ row: row.number, column: cell.address, message: "Use plain values. Formulas, links and unsupported cell types cannot be imported." });
    } else if (typeof value === "string") {
      const limit = JSON_HEADERS.has(headers[cell.fullAddress.col - 1] ?? "") ? MAX_SPECIFICATION_CELL_LENGTH : MAX_CELL_LENGTH;
      if (value.length > limit) issues.push({ row: row.number, column: cell.address, message: `Use up to ${limit} characters per cell.` });
    }
  }));
  return {
    sheet, issues, named, extended, multiSheet, technicalColumns, simple, headers: currentHeaders,
    specificationSheet: multiSheet ? book.getWorksheet(MATERIAL_WORKBOOK_SPECIFICATION_SHEET) : undefined,
    headingsMatch: headers.every((header, index) =>
    sheet.getRow(HEADER_ROW).getCell(index + 1).value === header) };
}

/** Reads only the material template's bounded, plain-value data. */
export async function parseMaterialWorkbookBuffer(buffer: ArrayBuffer): Promise<MaterialWorkbookResult> {
  try {
    const { sheet, issues, named, extended, multiSheet, technicalColumns, simple, headers, specificationSheet, headingsMatch } = await readMaterialSheet(buffer, false);
    if (issues.length) return { workbook: null, issues };
    if ((!named && sheet.getCell("A1").value !== FORMAT) || sheet.getCell("A2").value !== "Main Line ID" ||
      sheet.getCell("A3").value !== "Revision ID" || sheet.getCell("A4").value !== "Expected version" || !headingsMatch) {
      return failure("Use the current Material Configuration template and keep its headings unchanged.");
    }
    const mainLineId = id.safeParse(sheet.getCell("B2").value);
    const revisionId = id.safeParse(sheet.getCell("B3").value);
    const expectedVersion = z.number().int().positive().safeParse(sheet.getCell("B4").value);
    if (!mainLineId.success || !revisionId.success || !expectedVersion.success) {
      return failure("The Main Line ID, revision ID or expected version is invalid.");
    }

    const rows: MaterialWorkbookRow[] = [];
    const references = new Map<string, number>();
    const ids = new Set<string>();
    for (let row = HEADER_ROW + 1; row <= sheet.rowCount; row++) {
      const cells = headers.map((_, index) => sheet.getRow(row).getCell(index + 1).value);
      if (cells.every(blank)) continue;
      if (multiSheet) recordMaterialWorkbookReference(references, cells.at(-1), row, issues);
      if (multiSheet && isUnusedTemplateRow(cells, headers)) continue;
      const operation = rowOperation(cells, named);
      const rowId = id.safeParse(cells[1]);
      const values = parseValues(cells, row, issues, named, extended, simple);
      const specificationRows = technicalColumns ? readMaterialTechnicalColumns(cells.slice(simple ? SIMPLE_BASE_HEADERS.length : EXTENDED_HEADERS.length), row, issues) : [];
      if (operation === "add") rows.push({ row, operation, values, ...(specificationRows.length && { specificationRows }) });
      else if (operation === "update" && rowId.success && !ids.has(rowId.data)) {
        ids.add(rowId.data);
        rows.push({ row, operation, id: rowId.data, values, ...(specificationRows.length && { specificationRows }) });
      } else {
        issues.push({ row, column: "id", message: "For updates keep the original exported saved id and use each saved item only once. New items receive IDs automatically." });
      }
    }
    const command: MaterialWorkbookCommand = {
      revisionId: revisionId.data, expectedVersion: expectedVersion.data,
      rows: attachMaterialWorkbookSpecifications(rows, specificationSheet, references, issues)
    };
    if (!rows.length && !issues.length) return failure("Add at least one material row before previewing.");
    if (new TextEncoder().encode(JSON.stringify(command)).length > MATERIAL_WORKBOOK_MAX_COMMAND_BYTES) {
      return failure("This workbook contains too much data for one import. Split the rows across smaller workbooks.");
    }
    return { workbook: { mainLineId: mainLineId.data, command }, issues };
  } catch (error) {
    return failure(error instanceof Error ? error.message : "The workbook could not be read.");
  }
}

const catalogueName = z.string().trim().min(1).max(240);

export async function parseMaterialCatalogueBuffer(buffer: ArrayBuffer): Promise<MaterialWorkbookResult<MaterialCatalogueCommand>> {
  try {
    const { sheet, issues, named, extended, multiSheet, technicalColumns, simple, headers, specificationSheet, headingsMatch } = await readMaterialSheet(buffer, true);
    if (issues.length) return { workbook: null, issues };
    if ((!named && sheet.getCell("A1").value !== CATALOGUE_FORMAT) || !headingsMatch) {
      return failure("Use the Material Configuration catalogue template and keep its headings unchanged.");
    }
    const rows: MaterialCatalogueRow[] = [];
    const references = new Map<string, number>();
    for (let row = HEADER_ROW + 1; row <= sheet.rowCount; row++) {
      const cells = headers.map((_, index) => sheet.getRow(row).getCell(index + 1).value);
      if (cells.every(blank)) continue;
      if (multiSheet) recordMaterialWorkbookReference(references, cells.at(-1), row, issues);
      if (multiSheet && isUnusedTemplateRow(cells, headers)) continue;
      const [basketCell, subCell, lineCell, revisionCell, versionCell, ...materialCells] = cells;
      const mainBasket = catalogueName.safeParse(basketCell);
      const subBasket = catalogueName.safeParse(subCell);
      const mainLine = catalogueName.safeParse(lineCell);
      if (!mainBasket.success) issues.push({ row, column: "Main Basket", message: "Enter the Main Basket name." });
      if (!subBasket.success && !blank(subCell)) issues.push({ row, column: "Sub Basket", message: "Enter the Sub Basket name or leave it blank for a direct Main Line." });
      if (!mainLine.success) issues.push({ row, column: "Main Line", message: "Enter the Main Line name." });

      const operation = rowOperation(materialCells, named);
      const rowId = id.safeParse(materialCells[1]);
      const revision = id.safeParse(revisionCell);
      const version = z.number().int().positive().safeParse(versionCell);
      const hasMetadata = !blank(revisionCell) || !blank(versionCell);
      if (operation !== "add" && operation !== "update") {
        issues.push({ row, column: "operation", message: "Use add or update." });
      } else if (operation === "update" && !rowId.success) {
        issues.push({ row, column: "id", message: "For updates keep the original exported saved id and use each saved item only once. New items receive IDs automatically." });
      }
      if ((operation === "update" || hasMetadata) && (!revision.success || !version.success)) {
        issues.push({ row, column: "Revision ID", message: "Download a fresh export and edit the original row." });
      }
      const values = parseValues(materialCells, row, issues, named, extended, simple);
      const specificationRows = technicalColumns ? readMaterialTechnicalColumns(materialCells.slice(simple ? SIMPLE_BASE_HEADERS.length : EXTENDED_HEADERS.length), row, issues) : [];
      if (mainBasket.success && mainLine.success && (operation === "add" || operation === "update")) {
        rows.push({ row, mainBasket: mainBasket.data, subBasket: subBasket.data ?? "", mainLine: mainLine.data,
          operation, ...(operation === "update" && { id: rowId.data }), revisionId: revision.data, expectedVersion: version.data, values, ...(specificationRows.length && { specificationRows }) });
      }
    }
    const command = { rows: attachMaterialWorkbookSpecifications(rows, specificationSheet, references, issues) };
    if (!rows.length && !issues.length) return failure("Add at least one material row before previewing.");
    if (new TextEncoder().encode(JSON.stringify(command)).length > MATERIAL_WORKBOOK_MAX_COMMAND_BYTES) {
      return failure("This workbook contains too much data for one import. Split the rows across smaller workbooks.");
    }
    return { workbook: command, issues };
  } catch (error) {
    return failure(error instanceof Error ? error.message : "The workbook could not be read.");
  }
}

function exportCell(value: unknown, header: string) {
  const cell = value && typeof value === "object" ? JSON.stringify(value) : value;
  const limit = JSON_HEADERS.has(header) ? MAX_SPECIFICATION_CELL_LENGTH : MAX_CELL_LENGTH;
  if (typeof cell === "string" && cell.length > limit) {
    throw new Error(`A saved value in ${header} exceeds the supported Excel cell limit. Edit that item here.`);
  }
  return cell;
}

function exportValues(item: MaterialWorkbookExport["items"][number]) {
  return SIMPLE_BASE_HEADERS.slice(2).map(column => {
    if (column === "Pack Quantity") return item.packQuantity?.quantity;
    if (column === "Before Delivery Responsible Roles" || column === "After Delivery Responsible Roles") {
      return item[extendedFields[column].key]?.map(role => MATERIAL_VERIFICATION_ROLE_LABELS[role]).join(", ");
    }
    if (column in extendedFields) return exportCell(item[extendedFields[column as keyof typeof extendedFields].key], column);
    if (column in extendedDetails) return exportCell(item.details?.[extendedDetails[column as keyof typeof extendedDetails].key], column);
    const field = MATERIAL_WORKBOOK_FIELDS.find(field => (namedFields[field as keyof typeof namedFields]?.label ?? field) === column)!;
    const named = namedFields[field as keyof typeof namedFields];
    return exportCell(named ? item[named.name] : item[field], column);
  });
}

function explainLegacyQuantity(sheet: import("exceljs").Worksheet, row: number, headers: readonly string[], item: MaterialWorkbookValues) {
  if (item.packQuantity && !item.materialUnitName) {
    sheet.getRow(row).getCell(headers.indexOf("Pack Quantity") + 1).note =
      "Saved pack quantity is retained when unchanged. Select Material Unit before changing Pack Quantity.";
  }
}

function addMaterialWorkbookTemplateRows(sheet: import("exceljs").Worksheet, specifications: import("exceljs").Worksheet,
  headers: readonly string[], types: readonly MaterialWorkbookTemplateType[]) {
  if (types.length > MATERIAL_WORKBOOK_MAX_ROWS) {
    throw new Error(`This template exceeds ${MATERIAL_WORKBOOK_MAX_ROWS} material types. Use the type filter to download fewer types.`);
  }
  const blocks = types.length ? types : [null];
  for (const [index, type] of blocks.entries()) {
    const localId = materialWorkbookRowReference(index + 1);
    const row = sheet.getRow(HEADER_ROW + index + 1);
    row.getCell(headers.length).value = localId;
    if (type) {
      row.getCell(headers.indexOf("Material Type") + 1).value = type.materialType;
      if (type.materialCategory) row.getCell(headers.indexOf("Material Category") + 1).value = type.materialCategory;
    }
    addMaterialWorkbookTemplateSpecifications(specifications, localId, type?.specificationReferences ?? []);
  }
}

export async function createMaterialCatalogueBuffer(source: MaterialCatalogueExport): Promise<ArrayBuffer> {
  const { default: { Workbook } } = await import("exceljs");
  const book = new Workbook();
  const sheet = book.addWorksheet(SHEET_NAME, { views: [{ state: "frozen", ySplit: HEADER_ROW }] });
  sheet.getCell("A1").value = SIMPLE_CATALOGUE_FORMAT;
  sheet.getRow(HEADER_ROW).values = SIMPLE_CATALOGUE_HEADERS;
  sheet.getRow(HEADER_ROW).font = { bold: true };
  SIMPLE_CATALOGUE_HEADERS.forEach((header, index) => {
    const column = sheet.getColumn(index + 1);
    column.width = Math.max(18, header.length + 4);
    column.hidden = ["Revision ID", "Expected version", "id"].includes(header);
  });
  const hasItems = source.lines.some(line => line.items.length > 0);
  const templateTypes = source.templateTypes ?? [];
  const references = !hasItems && source.templateTypes
    ? templateTypes.flatMap(type => type.specificationReferences)
    : source.specificationReferences ?? source.lines.flatMap(line => line.specificationReferences ?? []);
  const specifications = addMaterialWorkbookReferenceSheets(book, references, !hasItems);
  let index = 0;
  for (const { mainBasket, subBasket, mainLine, revisionId, expectedVersion, items } of source.lines) {
    for (const item of items) {
      const localId = materialWorkbookRowReference(++index);
      const technical = exportMaterialTechnicalColumns(item);
      sheet.addRow([mainBasket, subBasket || null, mainLine, revisionId, expectedVersion, "update", item.id, ...exportValues(item), ...technical.cells, localId]);
      explainLegacyQuantity(sheet, sheet.rowCount, SIMPLE_CATALOGUE_HEADERS, item);
      addMaterialWorkbookSpecificationRows(specifications, localId, materialWorkbookTechnicalEntries(technical.remaining, item).filter(entry => !technical.moved.has(entry.specification)));
    }
  }
  if (!hasItems) addMaterialWorkbookTemplateRows(sheet, specifications, SIMPLE_CATALOGUE_HEADERS, templateTypes);
  if (source.hierarchy) addMaterialHierarchy(book, sheet, source.hierarchy);
  return new Uint8Array(await book.xlsx.writeBuffer()).slice().buffer;
}

export async function createMaterialWorkbookBuffer(mainLineId: string, source: MaterialWorkbookExport, includeItems: boolean): Promise<ArrayBuffer> {
  const { default: { Workbook } } = await import("exceljs");
  if (includeItems && source.items.length > MATERIAL_WORKBOOK_MAX_ROWS) {
    throw new Error(`This Main Line has more than ${MATERIAL_WORKBOOK_MAX_ROWS} items. Download the blank template for new items.`);
  }
  const book = new Workbook();
  const sheet = book.addWorksheet(SHEET_NAME, { views: [{ state: "frozen", ySplit: HEADER_ROW }] });
  sheet.addRow([SIMPLE_FORMAT]);
  sheet.addRow(["Main Line ID", mainLineId]);
  sheet.addRow(["Revision ID", source.revisionId]);
  sheet.addRow(["Expected version", source.expectedVersion]);
  sheet.addRow(SIMPLE_HEADERS).font = { bold: true };
  for (const row of [2, 3, 4]) sheet.getRow(row).hidden = true;
  SIMPLE_HEADERS.forEach((header, index) => {
    const column = sheet.getColumn(index + 1);
    column.width = Math.max(18, header.length + 4);
    column.hidden = header === "id";
  });
  const template = !includeItems || source.items.length === 0;
  const templateTypes = source.templateTypes ?? [];
  const references = template && source.templateTypes ? templateTypes.flatMap(type => type.specificationReferences) : source.specificationReferences ?? [];
  const specifications = addMaterialWorkbookReferenceSheets(book, references, template);
  if (includeItems) {
    const rows = source.items.map((item, index) => ({
      row: HEADER_ROW + index + 1, operation: "update", id: item.id,
      values: parseValues(["update", item.id, ...exportValues(item)], HEADER_ROW + index + 1, [], true, true, true),
      ...(item.specifications?.length && { specificationRows: item.specifications.flatMap(({ attachmentFilename: _filename, ...entry }, row) => entry.value === "" ? [] : [{ ...entry, row: row + 2 }]) })
    }));
    if (new TextEncoder().encode(JSON.stringify({ revisionId: source.revisionId, expectedVersion: source.expectedVersion, rows })).length > MATERIAL_WORKBOOK_MAX_COMMAND_BYTES) {
      throw new Error("The saved items exceed the bulk update limit. Use the template for smaller updates or edit the items here.");
    }
    for (const [index, item] of source.items.entries()) {
      const localId = materialWorkbookRowReference(index + 1);
      const technical = exportMaterialTechnicalColumns(item);
      sheet.addRow(["update", item.id, ...exportValues(item), ...technical.cells, localId]);
      explainLegacyQuantity(sheet, sheet.rowCount, SIMPLE_HEADERS, item);
      addMaterialWorkbookSpecificationRows(specifications, localId, materialWorkbookTechnicalEntries(technical.remaining, item).filter(entry => !technical.moved.has(entry.specification)));
    }
  }
  if (template) addMaterialWorkbookTemplateRows(sheet, specifications, SIMPLE_HEADERS, templateTypes);
  return new Uint8Array(await book.xlsx.writeBuffer()).slice().buffer;
}

export function readMaterialWorkbook(file: File, signal: AbortSignal): Promise<MaterialWorkbookResult> {
  return readWorkbook(file, signal, false, parseMaterialWorkbookBuffer);
}

export function readMaterialCatalogue(file: File, signal: AbortSignal): Promise<MaterialWorkbookResult<MaterialCatalogueCommand>> {
  return readWorkbook(file, signal, true, parseMaterialCatalogueBuffer);
}

async function readWorkbook<T>(file: File, signal: AbortSignal, catalogue: boolean,
  parse: (buffer: ArrayBuffer) => Promise<MaterialWorkbookResult<T>>): Promise<MaterialWorkbookResult<T>> {
  if (!/\.xlsx$/iu.test(file.name)) return failure("Choose an .xlsx workbook.");
  if (file.size > VENDOR_INDUCTION_WORKBOOK_MAX_BYTES) return failure("The workbook must be 5 MiB or smaller.");
  let buffer: ArrayBuffer;
  try { buffer = await file.arrayBuffer(); }
  catch { return failure("The workbook could not be read. Choose the file again."); }
  if (signal.aborted) return failure("Workbook preview cancelled.");
  if (typeof Worker === "undefined") return parse(buffer);
  return new Promise(resolve => {
    let worker: Worker;
    try { worker = new Worker(new URL("./materialWorkbook.worker.ts", import.meta.url), { type: "module" }); }
    catch { resolve(failure("The workbook reader could not start.")); return; }
    const finish = (result: MaterialWorkbookResult<T>) => {
      clearTimeout(timeout);
      signal.removeEventListener("abort", cancel);
      worker.terminate();
      resolve(result);
    };
    const cancel = () => finish(failure("Workbook preview cancelled."));
    const timeout = setTimeout(() => finish(failure("The workbook took too long to read.")), 20_000);
    signal.addEventListener("abort", cancel, { once: true });
    worker.onmessage = (event: MessageEvent<MaterialWorkbookResult<T>>) => finish(event.data);
    worker.onerror = () => finish(failure("The workbook could not be read."));
    worker.postMessage({ buffer, catalogue }, [buffer]);
  });
}

export async function downloadMaterialWorkbook(mainLineId: string, source: MaterialWorkbookExport, includeItems: boolean): Promise<void> {
  const buffer = await createMaterialWorkbookBuffer(mainLineId, source, includeItems);
  downloadWorkbook(buffer, includeItems ? "Lisno-material-configuration.xlsx" : "Lisno-material-configuration-template.xlsx");
}

export async function downloadMaterialCatalogue(source?: MaterialCatalogueExport, includeItems = Boolean(source)): Promise<void> {
  const buffer = await createMaterialCatalogueBuffer(source ?? { lines: [] });
  downloadWorkbook(buffer, includeItems ? "Lisno-material-catalogue.xlsx" : "Lisno-material-catalogue-template.xlsx");
}

function downloadWorkbook(buffer: ArrayBuffer, filename: string) {
  const url = URL.createObjectURL(new Blob([buffer], { type: VENDOR_INDUCTION_WORKBOOK_MIME }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  try {
    document.body.append(anchor);
    anchor.click();
  } finally {
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1_000);
  }
}
