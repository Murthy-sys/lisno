import type { Workbook, Worksheet } from "exceljs";
import { MATERIAL_WORKBOOK_HEADER_ROW, MATERIAL_WORKBOOK_MAX_ROWS, type MaterialCatalogueHierarchyEntry } from "../../../../shared/knowledge/materialConfigurationWorkbook";

export const HIERARCHY_SHEET = "Hierarchy Reference";
const MAX_REFERENCES = 20_000;
const exactLookup = (expression: string) => `SUBSTITUTE(SUBSTITUTE(SUBSTITUTE(${expression},"~","~~"),"*","~*"),"?","~?")`;
const range = (column: string, start: number, end = start, endColumn = column) => `'${HIERARCHY_SHEET}'!$${column}$${start}:$${endColumn}$${end}`;

/** Plain internal lists, grouped by stable parent IDs. No workbook formula cells or external references. */
export function addMaterialHierarchy(book: Workbook, materials: Worksheet, hierarchy: readonly MaterialCatalogueHierarchyEntry[]) {
  if (hierarchy.length > 5_000) throw new Error("The destination hierarchy exceeds the workbook reference limit.");
  const reference = book.addWorksheet(HIERARCHY_SHEET, { state: "veryHidden" });
  reference.getRow(1).values = ["Main Basket", "Basket lookup", "Sub Basket range", "Path lookup", "Main Line range", "Choice", "Stable ID", "Main Basket ID"];
  // Empty list for a missing or changed parent selection.
  reference.getCell("F2").value = "";
  let choiceRow = 3;
  let pathRow = 2;
  const baskets = new Map<string, MaterialCatalogueHierarchyEntry[]>();
  for (const entry of hierarchy) {
    if (!entry.subBasketId) continue;
    baskets.set(entry.mainBasketId, [...(baskets.get(entry.mainBasketId) ?? []), entry]);
  }
  let basketRow = 2;
  for (const entries of baskets.values()) {
    const basket = entries[0]!;
    reference.getCell(`A${basketRow}`).value = basket.mainBasket;
    reference.getCell(`B${basketRow}`).value = basket.mainBasket;
    reference.getCell(`H${basketRow}`).value = basket.mainBasketId;
    const subs = new Map<string, MaterialCatalogueHierarchyEntry[]>();
    for (const entry of entries) subs.set(entry.subBasketId, [...(subs.get(entry.subBasketId) ?? []), entry]);
    const start = choiceRow;
    for (const lines of subs.values()) {
      reference.getCell(`F${choiceRow}`).value = lines[0]!.subBasket;
      reference.getCell(`G${choiceRow++}`).value = lines[0]!.subBasketId;
    }
    reference.getCell(`C${basketRow++}`).value = range("F", start, choiceRow - 1);
    for (const lines of subs.values()) {
      const sub = lines[0]!;
      const lineStart = choiceRow;
      for (const line of new Map(lines.map(line => [line.mainLineId, line])).values()) {
        reference.getCell(`F${choiceRow}`).value = line.mainLine;
        reference.getCell(`G${choiceRow++}`).value = line.mainLineId;
      }
      reference.getCell(`D${pathRow}`).value = `${basket.mainBasket.length}:${basket.mainBasket}${sub.subBasket}`;
      reference.getCell(`E${pathRow++}`).value = range("F", lineStart, choiceRow - 1);
    }
  }
  const empty = range("F", 2);
  for (let row = MATERIAL_WORKBOOK_HEADER_ROW + 1; row <= MATERIAL_WORKBOOK_HEADER_ROW + MATERIAL_WORKBOOK_MAX_ROWS; row++) {
    const formulas = [
      `INDIRECT("${baskets.size ? range("A", 2, basketRow - 1) : empty}")`,
      `INDIRECT(IFERROR(VLOOKUP(${exactLookup(`$A${row}`)},INDIRECT("${range("B", 2, Math.max(2, basketRow - 1), "C")}"),2,FALSE),"${empty}"))`,
      `INDIRECT(IFERROR(VLOOKUP(${exactLookup(`LEN($A${row})&":"&$A${row}&$B${row}`)},INDIRECT("${range("D", 2, Math.max(2, pathRow - 1), "E")}"),2,FALSE),"${empty}"))`
    ];
    formulas.forEach((formula, index) => {
      materials.getRow(row).getCell(index + 1).dataValidation = {
        type: "list", allowBlank: true, formulae: [formula], showErrorMessage: true, errorStyle: "stop",
        errorTitle: "Choose an existing destination", error: "Select the parent first, then choose from this list. Reselect children after changing a parent."
      };
    });
  }
}

export function validateMaterialHierarchySheet(sheet: Worksheet) {
  if (sheet.state !== "veryHidden" || sheet.columnCount > 8 || sheet.rowCount > MAX_REFERENCES) {
    throw new Error("Keep the internal hierarchy reference worksheet unchanged.");
  }
  sheet.eachRow(row => row.eachCell(cell => {
    if (typeof cell.value !== "string" || cell.value.length > 4_000) {
      throw new Error("Use plain text in the internal hierarchy reference worksheet.");
    }
  }));
}
