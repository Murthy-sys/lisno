import { z } from "zod";
import {
  MATERIAL_WORKBOOK_FIELDS,
  MATERIAL_WORKBOOK_HEADER_ROW,
  MATERIAL_WORKBOOK_MAX_COMMAND_BYTES,
  MATERIAL_WORKBOOK_MAX_ROWS,
  type MaterialWorkbookCommand,
  type MaterialWorkbookExport,
  type MaterialWorkbookIssue,
  type MaterialWorkbookRow,
  type MaterialWorkbookValues
} from "../../../../shared/knowledge/materialConfigurationWorkbook";
import { inspectWorkbookArchive, VENDOR_INDUCTION_WORKBOOK_MAX_BYTES, VENDOR_INDUCTION_WORKBOOK_MIME } from "../../../../shared/knowledge/vendorInductionWorkbook";

const SHEET_NAME = "Material Configuration";
const FORMAT = "Lisno Material Configuration v1";
const HEADER_ROW = MATERIAL_WORKBOOK_HEADER_ROW;
const MAX_CELL_LENGTH = 4_000;
const MAX_SPECIFICATION_CELL_LENGTH = 32_767;
const MAX_RELATIONSHIPS_BYTES = 256 * 1024;
const HEADERS = ["operation", "id", ...MATERIAL_WORKBOOK_FIELDS, "clearFields"];
const CLEARABLE_FIELDS = new Set(["verificationBeforeDelivery", "verificationAfterDelivery", "leadTime", "stockCheckRequired", "packQuantity"]);
const specificationColumn = HEADERS.indexOf("specification") + 1;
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
} satisfies Record<keyof MaterialWorkbookValues, z.ZodType>;

interface ParsedWorkbook {
  readonly mainLineId: string;
  readonly command: MaterialWorkbookCommand;
}
export interface MaterialWorkbookResult {
  readonly workbook: ParsedWorkbook | null;
  readonly issues: readonly MaterialWorkbookIssue[];
}

const failure = (message: string): MaterialWorkbookResult => ({ workbook: null, issues: [{ row: null, message }] });
const blank = (value: unknown) => value === null || value === undefined || value === "";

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

function parseValues(cells: readonly unknown[], row: number, issues: MaterialWorkbookIssue[]): MaterialWorkbookValues {
  const values: MaterialWorkbookValues = {};
  const clearCell = cells.at(-1);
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
      const parsed = fields[field].safeParse(typeof value === "string" ? value.trim() : value);
      if (parsed.success) Object.assign(values, { [field]: parsed.data });
      else issues.push({ row, column: field, message: "Enter a valid value for this field." });
    }
  }
  return values;
}

/** Reads only the material template's bounded, plain-value data. */
export async function parseMaterialWorkbookBuffer(buffer: ArrayBuffer): Promise<MaterialWorkbookResult> {
  try {
    await verifyArchive(buffer);
    const { default: { Workbook } } = await import("exceljs");
    const book = new Workbook();
    await book.xlsx.load(buffer);
    const sheet = book.getWorksheet(SHEET_NAME);
    if (book.worksheets.length !== 1 || !sheet || sheet.state !== "visible") return failure(`Use a workbook with one visible "${SHEET_NAME}" sheet.`);
    if (sheet.rowCount > HEADER_ROW + MATERIAL_WORKBOOK_MAX_ROWS || sheet.columnCount > HEADERS.length) {
      return failure(`Use the template columns and up to ${MATERIAL_WORKBOOK_MAX_ROWS} material rows.`);
    }
    const issues: MaterialWorkbookIssue[] = [];
    sheet.eachRow(row => row.eachCell(cell => {
      const value = cell.value;
      if (row.number < HEADER_ROW && (cell.fullAddress.col > 2 || (row.number === 1 && cell.fullAddress.col > 1))) {
        issues.push({ row: row.number, column: cell.address, message: "Keep the template metadata rows unchanged." });
      } else if (typeof value === "object" && value !== null) {
        issues.push({ row: row.number, column: cell.address, message: "Use plain values. Formulas, links and unsupported cell types cannot be imported." });
      } else if (typeof value === "string") {
        const limit = cell.fullAddress.col === specificationColumn ? MAX_SPECIFICATION_CELL_LENGTH : MAX_CELL_LENGTH;
        if (value.length > limit) issues.push({ row: row.number, column: cell.address, message: `Use up to ${limit} characters per cell.` });
      }
    }));
    if (issues.length) return { workbook: null, issues };
    if (sheet.getCell("A1").value !== FORMAT || sheet.getCell("A2").value !== "Main Line ID" ||
      sheet.getCell("A3").value !== "Revision ID" || sheet.getCell("A4").value !== "Expected version" ||
      HEADERS.some((header, index) => sheet.getRow(HEADER_ROW).getCell(index + 1).value !== header)) {
      return failure("Use the current Material Configuration template and keep its headings unchanged.");
    }
    const mainLineId = id.safeParse(sheet.getCell("B2").value);
    const revisionId = id.safeParse(sheet.getCell("B3").value);
    const expectedVersion = z.number().int().positive().safeParse(sheet.getCell("B4").value);
    if (!mainLineId.success || !revisionId.success || !expectedVersion.success) {
      return failure("The Main Line ID, revision ID or expected version is invalid.");
    }

    const rows: MaterialWorkbookRow[] = [];
    const ids = new Set<string>();
    for (let row = HEADER_ROW + 1; row <= sheet.rowCount; row++) {
      const cells = HEADERS.map((_, index) => sheet.getRow(row).getCell(index + 1).value);
      if (cells.every(blank)) continue;
      const operation = typeof cells[0] === "string" ? cells[0].trim().toLowerCase() : "";
      const rowId = id.safeParse(cells[1]);
      const values = parseValues(cells, row, issues);
      if (operation === "add" && blank(cells[1])) rows.push({ row, operation, values });
      else if (operation === "update" && rowId.success && !ids.has(rowId.data)) {
        ids.add(rowId.data);
        rows.push({ row, operation, id: rowId.data, values });
      } else {
        issues.push({ row, column: "id", message: "Use add with an empty ID, or update with a unique exported row ID." });
      }
    }
    if (!rows.length && !issues.length) return failure("Add at least one material row before previewing.");
    const command: MaterialWorkbookCommand = { revisionId: revisionId.data, expectedVersion: expectedVersion.data, rows };
    if (new TextEncoder().encode(JSON.stringify(command)).length > MATERIAL_WORKBOOK_MAX_COMMAND_BYTES) {
      return failure("This workbook contains too much data for one import. Split the rows across smaller workbooks.");
    }
    return { workbook: { mainLineId: mainLineId.data, command }, issues };
  } catch (error) {
    return failure(error instanceof Error ? error.message : "The workbook could not be read.");
  }
}

export async function createMaterialWorkbookBuffer(mainLineId: string, source: MaterialWorkbookExport, includeItems: boolean): Promise<ArrayBuffer> {
  const { default: { Workbook } } = await import("exceljs");
  if (includeItems && source.items.length > MATERIAL_WORKBOOK_MAX_ROWS) {
    throw new Error(`This Main Line has more than ${MATERIAL_WORKBOOK_MAX_ROWS} items. Download the blank template for new items.`);
  }
  const book = new Workbook();
  const sheet = book.addWorksheet(SHEET_NAME, { views: [{ state: "frozen", ySplit: HEADER_ROW }] });
  sheet.addRow([FORMAT]);
  sheet.addRow(["Main Line ID", mainLineId]);
  sheet.addRow(["Revision ID", source.revisionId]);
  sheet.addRow(["Expected version", source.expectedVersion]);
  sheet.addRow(HEADERS).font = { bold: true };
  HEADERS.forEach((header, index) => { sheet.getColumn(index + 1).width = Math.max(18, header.length + 4); });
  if (includeItems) {
    const rows = source.items.map((item, index) => ({
      row: HEADER_ROW + index + 1, operation: "update", id: item.id,
      values: Object.fromEntries(MATERIAL_WORKBOOK_FIELDS.map(field => [field, item[field]]))
    }));
    if (new TextEncoder().encode(JSON.stringify({ revisionId: source.revisionId, expectedVersion: source.expectedVersion, rows })).length > MATERIAL_WORKBOOK_MAX_COMMAND_BYTES) {
      throw new Error("The saved items exceed the bulk update limit. Use the template for smaller updates or edit the items here.");
    }
    for (const item of source.items) {
      const values = MATERIAL_WORKBOOK_FIELDS.map(field => {
        const value = item[field];
        const cell = value && typeof value === "object" ? JSON.stringify(value) : value;
        if (field === "specification" && typeof cell === "string" && cell.length > MAX_SPECIFICATION_CELL_LENGTH) {
          throw new Error("A saved specification exceeds Excel's cell limit. Edit that item here.");
        }
        return cell;
      });
      sheet.addRow(["update", item.id, ...values]);
    }
  }
  return new Uint8Array(await book.xlsx.writeBuffer()).slice().buffer;
}

export async function readMaterialWorkbook(file: File, signal: AbortSignal): Promise<MaterialWorkbookResult> {
  if (!/\.xlsx$/iu.test(file.name)) return failure("Choose an .xlsx workbook.");
  if (file.size > VENDOR_INDUCTION_WORKBOOK_MAX_BYTES) return failure("The workbook must be 5 MiB or smaller.");
  let buffer: ArrayBuffer;
  try { buffer = await file.arrayBuffer(); }
  catch { return failure("The workbook could not be read. Choose the file again."); }
  if (signal.aborted) return failure("Workbook preview cancelled.");
  if (typeof Worker === "undefined") return parseMaterialWorkbookBuffer(buffer);
  return new Promise(resolve => {
    let worker: Worker;
    try { worker = new Worker(new URL("./materialWorkbook.worker.ts", import.meta.url), { type: "module" }); }
    catch { resolve(failure("The workbook reader could not start.")); return; }
    const finish = (result: MaterialWorkbookResult) => {
      clearTimeout(timeout);
      signal.removeEventListener("abort", cancel);
      worker.terminate();
      resolve(result);
    };
    const cancel = () => finish(failure("Workbook preview cancelled."));
    const timeout = setTimeout(() => finish(failure("The workbook took too long to read.")), 20_000);
    signal.addEventListener("abort", cancel, { once: true });
    worker.onmessage = (event: MessageEvent<MaterialWorkbookResult>) => finish(event.data);
    worker.onerror = () => finish(failure("The workbook could not be read."));
    worker.postMessage(buffer, [buffer]);
  });
}

export async function downloadMaterialWorkbook(mainLineId: string, source: MaterialWorkbookExport, includeItems: boolean): Promise<void> {
  const buffer = await createMaterialWorkbookBuffer(mainLineId, source, includeItems);
  const url = URL.createObjectURL(new Blob([buffer], { type: VENDOR_INDUCTION_WORKBOOK_MIME }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = includeItems ? "Lisno-material-configuration.xlsx" : "Lisno-material-configuration-template.xlsx";
  try {
    document.body.append(anchor);
    anchor.click();
  } finally {
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1_000);
  }
}
