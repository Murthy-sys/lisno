import { Workbook } from "exceljs";
import { describe, expect, it } from "vitest";
import { MATERIAL_WORKBOOK_FIELDS } from "../../../../shared/knowledge/materialConfigurationWorkbook";
import { createMaterialWorkbookBuffer, parseMaterialWorkbookBuffer } from "./materialWorkbook";

const sample = {
  id: "material-1", description: "Marine plywood", brandId: "brand-1", materialTypeId: "type-1", packSize: "Box",
  minimumOrderQuantity: 2, verificationBeforeDelivery: false, stockCheckRequired: true,
  packQuantity: { quantity: "12.50", unit: "each" },
  specification: { definitionId: "definition-2", values: { "waterproof": true, "finish": "finish-1", "thickness": "1.25" } }
};
const revision = { expectedVersion: 7, revisionId: "revision-7" };

async function workbook() {
  const book = new Workbook();
  await book.xlsx.load(await createMaterialWorkbookBuffer("main-1", { ...revision, items: [] }, false));
  return book;
}

async function parse(book: Workbook) {
  return parseMaterialWorkbookBuffer(new Uint8Array(await book.xlsx.writeBuffer()).slice().buffer);
}

describe("Material Configuration workbook", () => {
  it("round-trips stable identity, false booleans, decimals and typed specification values without exposing protected prices", async () => {
    const protectedItem = { ...sample, pricePaise: 91_786, materialGroupId: "protected-group" };
    const buffer = await createMaterialWorkbookBuffer("main-1", { ...revision, items: [protectedItem] }, true);
    const book = new Workbook();
    await book.xlsx.load(buffer);
    expect(JSON.stringify(book.getWorksheet(1)?.getSheetValues())).not.toMatch(/pricePaise|91786|protected-group/);
    const result = await parseMaterialWorkbookBuffer(buffer);
    const { id, ...values } = sample;
    expect(result).toEqual({
      workbook: { mainLineId: "main-1", command: { ...revision, rows: [{ row: 6, id, operation: "update", values }] } }, issues: []
    });
  });

  it("round-trips maximum-length text specification values inside the JSON cell", async () => {
    const item = { ...sample, specification: { definitionId: "definition-2", values: { finish: "A".repeat(4_000) } } };
    const buffer = await createMaterialWorkbookBuffer("main-1", { ...revision, items: [item] }, true);
    expect((await parseMaterialWorkbookBuffer(buffer)).workbook?.command.rows[0]?.values.specification).toEqual(item.specification);
  });

  it("distinguishes additions, omitted values and explicit clears", async () => {
    const book = await workbook();
    const sheet = book.getWorksheet(1)!;
    sheet.addRow(["add", null, sample.description, sample.brandId, sample.materialTypeId, sample.packSize, 2]);
    const row = sheet.addRow(["update", "material-1"]);
    row.getCell(MATERIAL_WORKBOOK_FIELDS.length + 3).value = "leadTime, packQuantity";
    const result = await parse(book);
    expect(result.issues).toEqual([]);
    expect(result.workbook?.command.rows).toEqual([
      { row: 6, operation: "add", values: { description: sample.description, brandId: sample.brandId, materialTypeId: sample.materialTypeId, packSize: sample.packSize, minimumOrderQuantity: 2 } },
      { row: 7, operation: "update", id: "material-1", values: { leadTime: null, packQuantity: null } }
    ]);
  });

  it("rejects duplicate updates, restricted clears and invalid specification values", async () => {
    const book = await workbook();
    const sheet = book.getWorksheet(1)!;
    const invalid = sheet.addRow(["update", "material-1"]);
    invalid.getCell(MATERIAL_WORKBOOK_FIELDS.indexOf("specification") + 3).value = '{"definitionId":"bad","values":{"numeric":123}}';
    invalid.getCell(MATERIAL_WORKBOOK_FIELDS.length + 3).value = "pricePaise, description, specification";
    sheet.addRow(["update", "material-1"]);
    const result = await parse(book);
    expect(result.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ row: 6, column: "clearFields", message: expect.stringContaining("pricePaise") }),
      expect.objectContaining({ row: 6, column: "clearFields", message: expect.stringContaining("description") }),
      expect.objectContaining({ row: 6, column: "specification" }),
      expect.objectContaining({ row: 7, column: "id" })
    ]));
  });

  it("rejects formulas with cached results and worksheet external links", async () => {
    const book = await workbook();
    const sheet = book.getWorksheet(1)!;
    sheet.addRow(["add", null, { formula: "1+2", result: 3 }]);
    const result = await parse(book);
    expect(result.workbook).toBeNull();
    expect(result.issues).toEqual([expect.objectContaining({ row: 6, column: "C6" })]);
    sheet.getCell("C6").value = { text: "Some website", hyperlink: "https://example.test" };
    expect((await parse(book)).issues).toEqual([{ row: null, message: "Remove external links before importing." }]);
  });

  it("rejects invalid archives, extended or hidden sheets and oversized rows", async () => {
    await expect(parseMaterialWorkbookBuffer(new ArrayBuffer(8))).resolves.toMatchObject({ workbook: null, issues: [{ row: null }] });
    const extra = await workbook();
    extra.addWorksheet("Other", { state: "hidden" }).addRow(["Untrusted"]);
    expect((await parse(extra)).issues[0].message).toContain("one visible");
    const long = await workbook();
    long.getWorksheet(1)!.getCell("C106").value = "Outside the material row limit";
    expect((await parse(long)).issues[0].message).toContain("up to 100 material rows");
  });
});
