import { assignMaterialWorkbookReferences } from "./materialWorkbookSheets";
import { Workbook } from "exceljs";
import { describe, expect, it } from "vitest";
import {
  MATERIAL_WORKBOOK_TECHNICAL_HEADERS, MATERIAL_WORKBOOK_TECHNICAL_COLUMNS,
  MATERIAL_WORKBOOK_EXTENDED_HEADERS, MATERIAL_WORKBOOK_FIELDS, MATERIAL_WORKBOOK_INSTRUCTIONS_SHEET,
  MATERIAL_WORKBOOK_MASTER_SHEET, MATERIAL_WORKBOOK_SPECIFICATION_SHEET
} from "../../../../shared/knowledge/materialConfigurationWorkbook";
import { createMaterialCatalogueBuffer, createMaterialWorkbookBuffer, parseMaterialCatalogueBuffer, parseMaterialWorkbookBuffer } from "./materialWorkbook";

const sample = {
  id: "material-1", description: "Marine plywood", brandId: "brand-1", materialTypeId: "type-1", packSize: "Box",
  minimumOrderQuantity: 2, verificationBeforeDelivery: false, stockCheckRequired: true,
  packQuantity: { quantity: "12.50", unit: "each" },
  specification: { definitionId: "definition-2", values: { "waterproof": true, "finish": "finish-1", "thickness": "1.25" } }
};
const namedSample = { ...sample, brandName: "Acme", materialTypeName: "Plywood",
  specificationByLabel: { Waterproof: true, Finish: "Matte", Thickness: "1.25" } };
const { brandId: _brand, materialTypeId: _type, specification: _technical, specificationByLabel: _labels, packQuantity: _quantity, ...namedFields } = namedSample;
const simpleValues = { ...namedFields, packQuantityAmount: sample.packQuantity.quantity };
const legacyHeaders = ["operation", "id", ...MATERIAL_WORKBOOK_FIELDS.map(field => (({ brandId: "Brand", materialTypeId: "Material Type", specification: "Specification" } as Record<string, string>)[field] ?? field)), "clearFields", ...MATERIAL_WORKBOOK_EXTENDED_HEADERS, ...MATERIAL_WORKBOOK_TECHNICAL_HEADERS, "Material Row ID"];
const revision = { expectedVersion: 7, revisionId: "revision-7" };

async function workbook() {
  const book = new Workbook();
  await book.xlsx.load(await createMaterialWorkbookBuffer("main-1", { ...revision, items: [] }, false));
  book.getWorksheet(1)!.getCell("A1").value = "Lisno Material Configuration v5";
  book.getWorksheet(1)!.getRow(5).values = legacyHeaders;
  // Existing parser fixtures build their own rows; fresh-template coverage below retains scaffolding.
  book.getWorksheet(1)!.spliceRows(6, 1);

  return book;
}

function omitNewSheets(book: Workbook) {
  for (const sheet of [...book.worksheets].slice(1)) book.removeWorksheet(sheet.id);
}

async function parse(book: Workbook) {
  return parseMaterialWorkbookBuffer(new Uint8Array(await book.xlsx.writeBuffer()).slice().buffer);
}

describe("Material Configuration workbook", () => {
  it("round-trips stable identity, false booleans, decimals and typed specification values without exposing protected prices", async () => {
    const protectedItem = { ...namedSample, pricePaise: 91_786, materialGroupId: "protected-group" };
    const buffer = await createMaterialWorkbookBuffer("main-1", { ...revision, items: [protectedItem] }, true);
    const book = new Workbook();
    await book.xlsx.load(buffer);
    const sheet = book.getWorksheet(1)!;
    expect(JSON.stringify(sheet.getSheetValues())).not.toMatch(/pricePaise|91786|protected-group|brand-1|type-1|definition-2/);
    expect(sheet.getColumn(2).hidden).toBe(true);
    expect(sheet.getRow(2).hidden).toBe(true);
    expect(sheet.getRow(3).hidden).toBe(true);
    expect(sheet.getRow(4).hidden).toBe(true);
    const result = await parseMaterialWorkbookBuffer(buffer);
    const { id, ...values } = simpleValues;
    expect(result).toEqual({
      workbook: { mainLineId: "main-1", command: { ...revision, rows: [{ row: 6, id, operation: "update", values }] } }, issues: []
    });
  });

  it("omits legacy specification payloads so saved values remain unchanged", async () => {
    const item = { ...namedSample, specificationByLabel: { Finish: "A".repeat(4_000) } };
    const buffer = await createMaterialWorkbookBuffer("main-1", { ...revision, items: [item] }, true);
    expect((await parseMaterialWorkbookBuffer(buffer)).workbook?.command.rows[0]?.values.specificationByLabel).toBeUndefined();
  });

  it("distinguishes additions, omitted values and explicit clears", async () => {
    const book = await workbook();
    const sheet = book.getWorksheet(1)!;
    sheet.addRow([null, null, sample.description, namedSample.brandName, namedSample.materialTypeName, sample.packSize, 2]);
    const row = sheet.addRow(["update", "material-1"]);
    row.getCell(MATERIAL_WORKBOOK_FIELDS.length + 3).value = "leadTime, packQuantity";
    const result = await parse(book);
    expect(result.issues).toEqual([]);
    expect(result.workbook?.command.rows).toEqual([
      { row: 6, operation: "add", values: { description: sample.description, brandName: namedSample.brandName, materialTypeName: namedSample.materialTypeName, packSize: sample.packSize, minimumOrderQuantity: 2 } },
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
      expect.objectContaining({ row: 6, column: "Specification" }),
      expect.objectContaining({ row: 7, column: "id" })
    ]));
  });

  it("keeps accepting existing ID-based workbooks", async () => {
    const book = await workbook();
    const sheet = book.getWorksheet(1)!;
    omitNewSheets(book);
    sheet.getCell("A1").value = "Lisno Material Configuration v1";
    sheet.getRow(5).values = ["operation", "id", ...MATERIAL_WORKBOOK_FIELDS, "clearFields"];
    sheet.spliceColumns(MATERIAL_WORKBOOK_FIELDS.length + 4, MATERIAL_WORKBOOK_EXTENDED_HEADERS.length + 21);
    sheet.addRow(["add", null, sample.description, sample.brandId, sample.materialTypeId, sample.packSize, 2]);
    const result = await parse(book);
    expect(result.issues).toEqual([]);
    expect(result.workbook?.command.rows[0]?.values).toMatchObject({ brandId: sample.brandId, materialTypeId: sample.materialTypeId });
  });

  it("retains the v2 named layout when new columns are absent", async () => {
    const book = await workbook();
    const sheet = book.getWorksheet(1)!;
    omitNewSheets(book);
    sheet.getCell("A1").value = "Lisno Material Configuration v2";
    sheet.spliceColumns(MATERIAL_WORKBOOK_FIELDS.length + 4, MATERIAL_WORKBOOK_EXTENDED_HEADERS.length + 21);
    sheet.addRow(["add", null, "Named row", "Acme", "Plywood", "Box", 2]);
    const result = await parse(book);
    expect(result.issues).toEqual([]);
    expect(result.workbook?.command.rows[0]?.values).toEqual({
      description: "Named row", brandName: "Acme", materialTypeName: "Plywood", packSize: "Box", minimumOrderQuantity: 2
    });
  });

  it("round-trips enhanced fields and keeps named brands and responsible roles distinct", async () => {
    const extended = {
      ...namedSample, materialName: "Weatherproof plywood", materialCategoryName: "Timber", materialUnitName: "Square metre",
      packUnitName: "Box", verificationBeforeDelivery: true, beforeDeliveryResponsibleRoles: ["designer", "site_manager"] as const,
      details: { sku: "PW-63", leadTimeDays: 10 },
      brandProducts: { Acme: { product: { code: "A63", finishes: ["Matte"] } }, Other: { product: { code: "O29" } } }
    };
    const source = { ...extended, beforeDeliveryResponsibleRoles: [...extended.beforeDeliveryResponsibleRoles] };
    const buffer = await createMaterialWorkbookBuffer("main-1", { ...revision, items: [source] }, true);
    const result = await parseMaterialWorkbookBuffer(buffer);
    expect(result.issues).toEqual([]);
    expect(result.workbook?.command.rows[0]?.values).toMatchObject({
      materialName: extended.materialName, materialCategoryName: extended.materialCategoryName,
      materialUnitName: extended.materialUnitName, packUnitName: extended.packUnitName,
      verificationBeforeDelivery: true, beforeDeliveryResponsibleRoles: ["designer", "site_manager"],
      details: extended.details, packQuantityAmount: "12.50"
    });
    expect(result.workbook?.command.rows[0]?.values.brandProducts).toBeUndefined();
    const book = new Workbook();
    await book.xlsx.load(buffer);
    const row = book.getWorksheet(1)!.getRow(6);
    const beforeRoleCol = (book.getWorksheet(1)!.getRow(5).values as string[]).indexOf("Before Delivery Responsible Roles");
    row.getCell(beforeRoleCol).value = "designer, Project Manager";
    expect((await parse(book)).workbook?.command.rows[0]?.values.beforeDeliveryResponsibleRoles).toEqual(["designer", "site_manager"]);
    row.getCell(beforeRoleCol).value = "designer, Financier";
    expect((await parse(book)).issues).toContainEqual(expect.objectContaining({ row: 6, column: "Before Delivery Responsible Roles" }));
  });

  it("flags orphan, duplicate and malformed child rows with their real sheet and row", async () => {
    const book = await workbook();
    const main = book.getWorksheet("Material Configuration")!;
    main.addRow(["add", null, "Row one", "Acme", "Plywood", "Box", 2]);
    setColumn(main, "Material Row ID", "M-001");
    const specification = book.getWorksheet(MATERIAL_WORKBOOK_SPECIFICATION_SHEET)!;
    const valid = specification.addRow(["M-001", "Thickness", 16, "mm"]);
    const duplicate = specification.addRow(["m-001", " Thickness ", "16", "mm"]);
    const orphan = specification.addRow(["missing", "Finish", "Satin"]);
    const result = await parse(book);
    expect(result.workbook?.command.rows[0]?.specificationRows).toMatchObject([{ row: valid.number, value: "16" }]);
    expect(result.issues).toMatchObject([
      { sheet: MATERIAL_WORKBOOK_SPECIFICATION_SHEET, row: duplicate.number, materialRow: 6, column: "Specification" },
      { sheet: MATERIAL_WORKBOOK_SPECIFICATION_SHEET, row: orphan.number, column: "Material Row ID" }
    ]);
    valid.getCell(3).value = { formula: "1+2", result: 3 };
    expect((await parse(book)).issues).toMatchObject([{ sheet: MATERIAL_WORKBOOK_SPECIFICATION_SHEET, row: valid.number, column: `C${valid.number}` }]);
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
    expect((await parse(extra)).issues[0].message).toContain("only the visible worksheets");
    const long = await workbook();
    long.getWorksheet(1)!.getCell("C106").value = "Outside the material row limit";
    expect((await parse(long)).issues[0].message).toContain("up to 100 material rows");
  });
});


describe("Material Configuration catalogue workbook", () => {
  const path = { mainBasket: "Interiors", subBasket: "Joinery", mainLine: "Cabinet" };

  it("round-trips exported paths and revision metadata across Main Lines", async () => {
    const buffer = await createMaterialCatalogueBuffer({ lines: [
      { ...path, ...revision, items: [{ ...namedSample, details: { leadTimeDays: 6, quality: { sampleRequired: true } } }] },
      { ...path, mainBasket: "Furniture", subBasket: "", ...revision, items: [namedSample] }
    ] });
    const book = new Workbook();
    await book.xlsx.load(buffer);
    const sheet = book.getWorksheet(1)!;
    for (const column of [4, 5, 7]) expect(sheet.getColumn(column).hidden).toBe(true);
    expect(sheet.getCell("J5").value).toBe("Material Type");
    expect(sheet.getCell("I6").value).toBe("Acme");
    const headings = sheet.getRow(5).values;
    expect(headings).not.toContain("Commercial Details");
    expect(headings).not.toContain("Quality Requirements");
    expect(headings).not.toContain("Delivery Details");
    const { id, ...values } = simpleValues;
    expect(await parseMaterialCatalogueBuffer(buffer)).toEqual({ issues: [], workbook: { rows: [
      { row: 6, ...path, ...revision, operation: "update", id, values: { ...values, details: { leadTimeDays: 6 } } },
      { row: 7, ...path, mainBasket: "Furniture", subBasket: "", ...revision, operation: "update", id, values }
    ] } });
  });

  it("accepts older extended exports and skips retired columns", async () => {
    const book = new Workbook();
    const sheet = book.addWorksheet("Material Configuration");
    sheet.getCell("A1").value = "Lisno Material Catalogue v3";
    sheet.getRow(5).values = ["Main Basket", "Sub Basket", "Main Line", "Revision ID", "Expected version", ...legacyHeaders.slice(0, -21)];
    sheet.getRow(6).values = [path.mainBasket, path.subBasket, path.mainLine, revision.revisionId, revision.expectedVersion, "update", namedSample.id];
    setColumn(sheet, "Lead Time Days", 4);
    const end = 29;
    for (const [index, label] of ["Commercial Details", "Quality Requirements", "Delivery Details"].entries()) {
      sheet.getRow(5).getCell(end + index + 1).value = label;
      sheet.getRow(6).getCell(end + index + 1).value = '{"retired":"Ignored"}';
    }
    const result = await parseMaterialCatalogueBuffer(new Uint8Array(await book.xlsx.writeBuffer()).slice().buffer);
    expect(result.issues).toEqual([]);
    expect(result.workbook?.rows[0]?.values.details).toEqual({ leadTimeDays: 4 });
  });

  it("preserves simplified columns and associates a different set of child values with each catalogue row", async () => {
    const buffer = await createMaterialCatalogueBuffer({
      lines: [
        { ...path, ...revision, items: [{ ...namedSample, specifications: [{ specification: "Thickness", value: "16", unit: "mm" }] }] },
        { ...path, mainLine: "Table", ...revision, items: [{ ...namedSample, specifications: [
          { specification: "Finish", value: ["Satin", "Gloss"], brand: "Acme", productCode: "AC-20" }
        ] }] }
      ],
      specificationReferences: [{ materialType: "Plywood", label: "Thickness", key: "Thickness",
        scope: "material", format: "measurement", unit: "mm", required: true }]
    });
    const book = new Workbook();
    await book.xlsx.load(buffer);
    const main = book.getWorksheet("Material Configuration")!;
    expect(main.getRow(5).values).not.toContain("Brand Products");
    expect(main.getRow(5).values).toContain("Length");
    expect(main.getRow(5).getCell(main.columnCount).value).toBe("Material Row ID");
    expect(book.worksheets.map(sheet => sheet.name)).toEqual([
      "Material Configuration", MATERIAL_WORKBOOK_SPECIFICATION_SHEET, MATERIAL_WORKBOOK_MASTER_SHEET, MATERIAL_WORKBOOK_INSTRUCTIONS_SHEET
    ]);
    expect(book.getWorksheet(MATERIAL_WORKBOOK_MASTER_SHEET)?.getCell("B2").value).toBe("Plywood");
    const result = await parseMaterialCatalogueBuffer(buffer);
    expect(result.issues).toEqual([]);
    expect(result.workbook?.rows[0]?.specificationRows).toMatchObject([{ row: 2, specification: "Thickness", value: "16", unit: "mm" }]);
    expect(result.workbook?.rows[0]?.values.specificationByLabel).toBeUndefined();
    expect(result.workbook?.rows[1]?.specificationRows).toMatchObject([
      { row: 18, specification: "Finish", value: '["Satin","Gloss"]', brand: "Acme", productCode: "AC-20" }
    ]);
  });

  it("accepts additions from the empty template and flags missing paths", async () => {
    const book = new Workbook();
    await book.xlsx.load(await createMaterialCatalogueBuffer({ lines: [] }));
    const sheet = book.getWorksheet(1)!;
    expect(sheet.rowCount).toBe(6);
    sheet.spliceRows(6, 1);
    sheet.addRow(["Interiors", null, "Cabinet", null, null, "add", null, sample.description]);
    sheet.addRow(["Interiors", null, null, null, null, "add", null, sample.description]);
    const result = await parseMaterialCatalogueBuffer(new Uint8Array(await book.xlsx.writeBuffer()).slice().buffer);
    expect(result.workbook?.rows[0]).toMatchObject({ operation: "add", mainBasket: "Interiors", subBasket: "", mainLine: "Cabinet" });
    expect(result.issues).toMatchObject([{ row: 7, column: "Main Line" }]);
  });
});

describe("material technical field parity", () => {
  const fields = [
    ["Length", "measurement", "mm"], ["Width", "measurement", "mm"],
    ["Height", "measurement", "mm"], ["Thickness", "measurement", "mm"],
    ["Diameter", "measurement", "mm"], ["Weight", "measurement", "kg"],
    ["Colour", "choice", ""], ["Finish", "choice", ""], ["Material Grade", "choice", ""],
    ["Material Composition", "text", ""], ["Product Model", "text", ""], ["Product Code", "text", ""],
    ["Technical Rating", "measurement", "W"], ["Warranty Period", "measurement", "months"],
    ["Technical Datasheet", "file", ""]
  ];
  const references = fields.map(([label, format, unit]) => ({
    materialType: "Plywood", key: label, label, format, unit: unit || undefined,
    scope: "material" as const, required: false,
    ...(format === "choice" && { allowedValues: ["Configured choice"], allowCustomValues: label === "Colour" })
  }));

  it("shows all applicable template fields, units and choices without importing illustrative defaults", async () => {
    const buffer = await createMaterialWorkbookBuffer("main-1", { ...revision, items: [], specificationReferences: references }, false);
    const book = new Workbook();
    await book.xlsx.load(buffer);
    const master = book.getWorksheet(MATERIAL_WORKBOOK_MASTER_SHEET)!;
    expect(master.rowCount).toBe(28);
    fields.forEach(([label, format, unit], index) => {
      expect(master.getRow(index + 2).getCell(6).value).toBe(label);
      expect(master.getRow(index + 2).getCell(8).value).toBe(format);
      expect(master.getRow(index + 2).getCell(10).value ?? "").toBe(unit);
    });
    expect(master.getRow(8).getCell(9).value).toBe("Configured choice (custom values allowed)");
    expect(book.getWorksheet(MATERIAL_WORKBOOK_SPECIFICATION_SHEET)!.rowCount).toBe(1);
    book.getWorksheet(1)!.addRow(["add", null, "New plywood", "Acme", "Plywood", "Box", 1]);
    expect((await parse(book)).workbook?.command.rows[0]?.specificationRows).toBeUndefined();
  });

  it("round-trips technical values and saved PDF notes while omitting unfilled values from the command", async () => {
    const specifications = fields.map(([specification, , unit]) => ({ specification, value: "", unit: unit || undefined }));
    specifications[0].value = "123.45";
    specifications[6].value = "Designer colour";
    const entries = [...specifications.map(entry => entry.specification === "Technical Datasheet"
      ? { ...entry, value: "saved-pdf-1", attachmentFilename: "technical-sheet.pdf" } : entry),
      { specification: "Product Code", value: "TECH-NEW", brand: "Acme", productCode: "SKU-ORIGINAL" }];
    const buffer = await createMaterialWorkbookBuffer("main-1", {
      ...revision, items: [{ ...namedSample, specifications: entries }], specificationReferences: references
    }, true);
    const book = new Workbook();
    await book.xlsx.load(buffer);
    const child = book.getWorksheet(MATERIAL_WORKBOOK_SPECIFICATION_SHEET)!;
    expect(child.rowCount).toBe(32);
    expect(child.getCell("C16").value).toBe("saved-pdf-1");
    expect(JSON.stringify(child.getCell("C16").note)).toContain("technical-sheet.pdf");
    const result = await parseMaterialWorkbookBuffer(buffer);
    expect(result.issues).toEqual([]);
    expect(result.workbook?.command.rows[0]?.specificationRows).toEqual([
      { row: 2, specification: "Length", value: "123.45", unit: "mm", brand: undefined, productCode: undefined },
      { row: 8, specification: "Colour", value: "Designer colour", unit: undefined, brand: undefined, productCode: undefined },
      { row: 16, specification: "Technical Datasheet", value: "saved-pdf-1", unit: undefined, brand: undefined, productCode: undefined },
      { row: 17, specification: "Product Code", value: "TECH-NEW", unit: undefined, brand: "Acme", productCode: "SKU-ORIGINAL" }
    ]);
    expect(JSON.stringify(result.workbook)).not.toMatch(/technical-sheet.pdf|attachmentFilename/);
  });

  it("rejects expanded exports exceeding the existing child-row limit", async () => {
    await expect(createMaterialWorkbookBuffer("main-1", {
      ...revision, items: [{ ...namedSample, specifications: Array.from({ length: 5001 }, (_, index) => ({ specification: "Field " + index, value: "" })) }]
    }, true)).rejects.toThrow("exceed 5000 rows");
  });
});

it("includes current fixed keys without a definition and still parses legacy product fields", async () => {
  const book = await workbook();
  const master = book.getWorksheet(MATERIAL_WORKBOOK_MASTER_SHEET)!;
  const keys: string[] = [];
  master.eachRow((row, index) => { if (index > 1) keys.push(String(row.getCell(5).value)); });
  expect(keys.filter(key => key.startsWith("technical."))).toHaveLength(12);
  expect(keys).not.toContain("technical.productCode");
  expect(keys).not.toContain("technical.productModel");
  expect(keys).not.toContain("technical.datasheet");
  const main = book.getWorksheet(1)!;
  const row = main.addRow([null, null, "Board", "Acme", "Plywood", "Box", 1]);
  row.getCell(main.columnCount).value = "M-001";
  book.getWorksheet(MATERIAL_WORKBOOK_SPECIFICATION_SHEET)!.addRow(["M-001", "technical.length", 1200, "mm"]);
  book.getWorksheet(MATERIAL_WORKBOOK_SPECIFICATION_SHEET)!.addRow(["M-001", "technical.productCode", "NEW-CODE", null, "Acme", "SAVED-CODE"]);
  const parsed = await parse(book);
  expect(parsed.issues).toEqual([]);
  expect(parsed.workbook?.command.rows[0]?.specificationRows).toEqual([
    expect.objectContaining({ specification: "technical.length", value: "1200", unit: "mm" }),
    expect.objectContaining({ specification: "technical.productCode", value: "NEW-CODE", productCode: "SAVED-CODE" })
  ]);
});


describe("ready-to-fill technical worksheets", () => {
  it("links the blank template's 12 fields to its material row and imports zero without defaults", async () => {
    const book = new Workbook();
    await book.xlsx.load(await createMaterialWorkbookBuffer("main-1", { ...revision, items: [] }, false));
    const main = book.getWorksheet(1)!;
    const child = book.getWorksheet(MATERIAL_WORKBOOK_SPECIFICATION_SHEET)!;
    expect(main.getRow(6).getCell(main.columnCount).value).toBe("M-001");
    expect(child.rowCount).toBe(1);
    expect(main.getRow(5).values).toEqual(expect.arrayContaining(MATERIAL_WORKBOOK_TECHNICAL_HEADERS));
    expect((await parse(book)).workbook).toBeNull();
    main.getRow(6).getCell(3).value = "New material";
    main.getRow(6).getCell(4).value = "Acme";
    setColumn(main, "Length", 0);
    setColumn(main, "Length unit", "mm");
    const result = await parse(book);
    expect(result.issues).toEqual([]);
    expect(result.workbook?.command.rows).toHaveLength(1);
    expect(result.workbook?.command.rows[0]?.specificationRows).toEqual([
      expect.objectContaining({ specification: "technical.length", value: "0", unit: "mm" })
    ]);
  });

  it("parses only the filled type block with its measurements, text and additional specifications", async () => {
    const book = new Workbook();
    await book.xlsx.load(await createMaterialWorkbookBuffer("main-1", { ...revision, items: [], templateTypes: [{
      materialTypeId: "tile", materialType: "Tile", materialCategoryId: "surface", materialCategory: "Surface",
      specificationReferences: [{ materialType: "Tile", materialCategory: "Surface", key: "slipRating", label: "Slip rating",
        scope: "material", format: "choice", allowedValues: ["R10", "R11"], required: true }]
    }, {
      materialTypeId: "board", materialType: "Board", materialCategoryId: "wood", materialCategory: "Wood",
      specificationReferences: [{ materialType: "Board", materialCategory: "Wood", key: "useClass", label: "Use class",
        scope: "material", format: "text", required: true }]
    }] }, false));
    const main = book.getWorksheet(1)!;
    const child = book.getWorksheet(MATERIAL_WORKBOOK_SPECIFICATION_SHEET)!;
    child.getCell("C2").value = 10;
    expect((await parse(book)).issues).toContainEqual(expect.objectContaining({
      sheet: MATERIAL_WORKBOOK_SPECIFICATION_SHEET, row: 2, materialRow: 6, column: "Material Row ID"
    }));
    main.getRow(6).getCell(3).value = "Floor tile";
    main.getRow(6).getCell(4).value = "Acme";
    setColumn(main, "Length", 10);
    setColumn(main, "Length unit", "mm");
    setColumn(main, "Colour", "Grey");
    child.getCell("C2").value = "R11";
    const result = await parse(book);
    expect(result.issues).toEqual([]);
    expect(result.workbook?.command.rows).toEqual([expect.objectContaining({
      row: 6, operation: "add",
      values: { description: "Floor tile", brandName: "Acme", materialTypeName: "Tile", materialCategoryName: "Surface" },
      specificationRows: [
        expect.objectContaining({ specification: "slipRating", value: "R11" }),
        expect.objectContaining({ specification: "technical.length", value: "10", unit: "mm" }),
        expect.objectContaining({ specification: "technical.colour", value: "Grey" })
      ]
    })]);
  });

  it("ignores unused scaffold while accepting 100 real material rows and rejects nonblank orphan values", async () => {
    const book = new Workbook();
    await book.xlsx.load(await createMaterialWorkbookBuffer("main-1", { ...revision, items: [] }, false));
    for (let index = 0; index < 100; index++) book.getWorksheet(1)!.addRow(["add", null, "Material " + index]);
    const result = await parse(book);
    expect(result.issues).toEqual([]);
    expect(result.workbook?.command.rows).toHaveLength(100);
    book.getWorksheet(MATERIAL_WORKBOOK_SPECIFICATION_SHEET)!.getCell("C2").value = 12;
    expect((await parse(book)).issues).toContainEqual(expect.objectContaining({
      sheet: MATERIAL_WORKBOOK_SPECIFICATION_SHEET, row: 2, column: "Material Row ID"
    }));
  });

  it("retains saved selectors and adds only missing fixed entries independently for two brands", async () => {
    const book = new Workbook();
    await book.xlsx.load(await createMaterialWorkbookBuffer("main-1", { ...revision, items: [{ ...namedSample, specifications: [
      { specification: "technical.length", value: "0", unit: "mm", brand: "Acme", productCode: "AC-1" },
      { specification: "technical.length", value: "42", unit: "cm", brand: "Other", productCode: "OT-2" }
    ] }] }, true));
    const child = book.getWorksheet(MATERIAL_WORKBOOK_SPECIFICATION_SHEET)!;
    expect(child.rowCount).toBe(31);
    for (const [brand, code] of [["Acme", "AC-1"], ["Other", "OT-2"]]) {
      const keys: string[] = [];
      child.eachRow(row => {
        if (row.getCell(5).value === brand) {
          keys.push(String(row.getCell(2).value));
          expect(row.getCell(6).value).toBe(code);
        }
      });
      expect(keys).toHaveLength(15);
      expect(new Set(keys).size).toBe(15);
    }
    const result = await parse(book);
    expect(result.issues).toEqual([]);
    expect(result.workbook?.command.rows[0]?.specificationRows).toHaveLength(2);
  });

  it("fills the catalogue scaffold through basket hierarchy and its existing linked technical rows", async () => {
    const book = new Workbook();
    await book.xlsx.load(await createMaterialCatalogueBuffer({ lines: [] }));
    const main = book.getWorksheet(1)!;
    const row = main.getRow(6);
    ["Interiors", "Walls", "Ceiling", null, null, "add", null, "Board", "Acme"].forEach((value, index) => {
      row.getCell(index + 1).value = value;
    });
    const child = book.getWorksheet(MATERIAL_WORKBOOK_SPECIFICATION_SHEET)!;
    setColumn(main, "Length", 1200);
    setColumn(main, "Length unit", "mm");
    const result = await parseMaterialCatalogueBuffer(new Uint8Array(await book.xlsx.writeBuffer()).slice().buffer);
    expect(result.issues).toEqual([]);
    expect(result.workbook?.rows).toEqual([expect.objectContaining({
      mainBasket: "Interiors", subBasket: "Walls", mainLine: "Ceiling",
      specificationRows: [expect.objectContaining({ specification: "technical.length", value: "1200", unit: "mm" })]
    })]);
  });
});


function setColumn(sheet: import("exceljs").Worksheet, name: string, value: string | number, row = 6) {
  let column = 0;
  sheet.getRow(5).eachCell((cell, index) => { if (cell.value === name) column = index; });
  expect(column).toBeGreaterThan(0);
  sheet.getRow(row).getCell(column).value = value;
}

describe("main-sheet technical columns", () => {
  it("roundtrips all twelve values and eight units and omits common child rows", async () => {
    const book = new Workbook();
    await book.xlsx.load(await createMaterialWorkbookBuffer("main-1", { ...revision, items: [] }, false));
    const main = book.getWorksheet(1)!;
    setColumn(main, "description", "Board");
    for (const field of MATERIAL_WORKBOOK_TECHNICAL_COLUMNS) {
      setColumn(main, field.label, "unitLabel" in field ? 12.5 : field.label + " value");
      if ("unitLabel" in field) setColumn(main, field.unitLabel, "mm");
    }
    const result = await parse(book);
    expect(result.issues).toEqual([]);
    expect(result.workbook!.command.rows[0]!.specificationRows).toEqual(MATERIAL_WORKBOOK_TECHNICAL_COLUMNS.map(field =>
      expect.objectContaining({ specification: `technical.${field.key}`, value: "unitLabel" in field ? "12.5" : field.label + " value",
        ...("unitLabel" in field && { unit: "mm" }) })));
    expect(book.getWorksheet(MATERIAL_WORKBOOK_SPECIFICATION_SHEET)!.rowCount).toBe(1);
  });

  it.each([[null, "mm"], [-1, "mm"], ["not a number", "mm"], [12, null]])("rejects incomplete or invalid measurements %s / %s", async (value, unit) => {
    const book = await workbook();
    const main = book.getWorksheet(1)!;
    setColumn(main, "description", "Board");
    if (value !== null) setColumn(main, "Length", value);
    if (unit !== null) setColumn(main, "Length unit", unit);
    expect((await parse(book)).issues).toContainEqual(expect.objectContaining({ column: "Length" }));
  });

  it.each([true, false])("merges equivalent duplicate sources and reports conflicts (equivalent=%s)", async equivalent => {
    const book = await workbook();
    const main = book.getWorksheet(1)!;
    setColumn(main, "description", "Board");
    setColumn(main, "Material Row ID", "M-001");
    setColumn(main, "Length", "12.00");
    setColumn(main, "Length unit", "mm");
    book.getWorksheet(MATERIAL_WORKBOOK_SPECIFICATION_SHEET)!.addRow(["M-001", "technical.length", equivalent ? 12 : 13, "mm"]);
    const result = await parse(book);
    if (equivalent) {
      expect(result.issues).toEqual([]);
      expect(result.workbook!.command.rows[0]!.specificationRows).toHaveLength(1);
    } else expect(result.issues).toContainEqual(expect.objectContaining({ column: "Length", message: expect.stringContaining("conflicts") }));
  });

  it("moves saved single-brand values into editable columns without stale child duplicates", async () => {
    const book = new Workbook();
    await book.xlsx.load(await createMaterialWorkbookBuffer("main-1", { ...revision, items: [{ ...namedSample,
      specifications: [{ specification: "technical.length", value: "10", unit: "mm", brand: "Acme" }] }] }, true));
    const main = book.getWorksheet(1)!;
    const children = book.getWorksheet(MATERIAL_WORKBOOK_SPECIFICATION_SHEET)!;
    const keys: unknown[] = [];
    children.eachRow(row => keys.push(row.getCell(2).value));
    expect(keys).not.toContain("technical.length");
    setColumn(main, "Length", 20);
    const result = await parse(book);
    expect(result.issues).toEqual([]);
    expect(result.workbook!.command.rows[0]!.specificationRows).toContainEqual(expect.objectContaining({ specification: "technical.length", value: "20" }));
  });

  it("accepts the v4 linked-sheet layout without technical columns", async () => {
    const book = await workbook();
    const main = book.getWorksheet(1)!;
    main.getCell("A1").value = "Lisno Material Configuration v4";
    main.spliceColumns(main.columnCount - 20, 20);
    main.addRow(["add", null, "Legacy board", "Acme"]);
    main.getRow(6).getCell(25).value = "M-001";
    book.getWorksheet(MATERIAL_WORKBOOK_SPECIFICATION_SHEET)!.addRow(["M-001", "technical.length", 9, "cm"]);
    const result = await parse(book);
    expect(result.issues).toEqual([]);
    expect(result.workbook!.command.rows[0]!.specificationRows).toContainEqual(expect.objectContaining({ specification: "technical.length", value: "9", unit: "cm" }));
  });
});


it("keeps a configured Length label separate from the fixed technical column", async () => {
  const book = await workbook();
  const main = book.getWorksheet(1)!;
  setColumn(main, "description", "Board");
  setColumn(main, "Material Row ID", "M-001");
  setColumn(main, "Length", 12);
  setColumn(main, "Length unit", "mm");
  book.getWorksheet(MATERIAL_WORKBOOK_SPECIFICATION_SHEET)!.addRow(["M-001", "Length", 99, "cm"]);
  const result = await parse(book);
  expect(result.issues).toEqual([]);
  expect(result.workbook!.command.rows[0]!.specificationRows).toHaveLength(2);
});

it("preserves an equivalent brand child and the column for other selected brands", async () => {
  const book = await workbook();
  const main = book.getWorksheet(1)!;
  setColumn(main, "description", "Board");
  setColumn(main, "Brand", "Acme");
  setColumn(main, "Brand Products", JSON.stringify({ Other: {} }));
  setColumn(main, "Material Row ID", "M-001");
  setColumn(main, "Length", 12);
  setColumn(main, "Length unit", "mm");
  book.getWorksheet(MATERIAL_WORKBOOK_SPECIFICATION_SHEET)!.addRow(["M-001", "technical.length", "12.0", "mm", "Acme"]);
  const result = await parse(book);
  expect(result.issues).toEqual([]);
  expect(result.workbook!.command.rows[0]!.specificationRows).toEqual([
    expect.objectContaining({ brand: "Acme", specification: "technical.length", value: "12.0" }),
    expect.objectContaining({ source: "material_column", specification: "technical.length", value: "12" })
  ]);
});

it("creates internal linked destination lists for 100 rows with empty lines and repeated child names", async () => {
  const hierarchy = [
    { mainBasket: "Interior", mainBasketId: "b1", subBasket: "Finishes", subBasketId: "s1", mainLine: "Paint", mainLineId: "l1", ...revision },
    { mainBasket: "Exterior", mainBasketId: "b2", subBasket: "Finishes", subBasketId: "s2", mainLine: "Render", mainLineId: "l2", ...revision }
  ];
  const bytes = await createMaterialCatalogueBuffer({ lines: [], hierarchy });
  const book = new Workbook();
  await book.xlsx.load(bytes);
  const reference = book.getWorksheet("Hierarchy Reference")!;
  expect(reference.state).toBe("veryHidden");
  expect(reference.getCell("D2").value).toBe("8:InteriorFinishes");
  expect(reference.getCell("D3").value).toBe("8:ExteriorFinishes");
  expect(reference.getCell("F4").value).toBe("Paint");
  expect(reference.getCell("G4").value).toBe("l1");
  expect(reference.getCell("F6").value).toBe("Render");
  const sheet = book.getWorksheet(1)!;
  for (let row = 6; row <= 105; row++) {
    expect(sheet.getCell(`A${row}`).dataValidation.type).toBe("list");
    for (const column of ["A", "B", "C"]) expect(String(sheet.getCell(`${column}${row}`).dataValidation.formulae![0]).length).toBeLessThanOrEqual(255);
    expect(sheet.getCell(`B${row}`).dataValidation.formulae![0]).toContain(`SUBSTITUTE($A${row}`);
    expect(sheet.getCell(`C${row}`).dataValidation.formulae![0]).toContain(`LEN($A${row})&":"&$A${row}&$B${row}`);
  }
  sheet.getCell("A6").value = "Interior";
  sheet.getCell("B6").value = "Finishes";
  sheet.getCell("C6").value = "Paint";
  sheet.getCell("H6").value = "New paint";
  const parsed = await parseMaterialCatalogueBuffer(new Uint8Array(await book.xlsx.writeBuffer()).slice().buffer);
  expect(parsed.issues).toEqual([]);
  expect(parsed.workbook?.rows[0]).toMatchObject({ mainBasket: "Interior", subBasket: "Finishes", mainLine: "Paint" });
  reference.getCell("F4").value = { formula: "1+1", result: 2 };
  expect((await parseMaterialCatalogueBuffer(new Uint8Array(await book.xlsx.writeBuffer()).slice().buffer)).issues[0]?.message).toMatch(/plain text/);
});


describe("simplified v6 material workbooks", () => {
  it.each([false, true])("uses numeric quantity and new local IDs (catalogue: %s)", async catalogue => {
    const book = new Workbook();
    await book.xlsx.load(catalogue
      ? await createMaterialCatalogueBuffer({ lines: [] })
      : await createMaterialWorkbookBuffer("main-1", { ...revision, items: [] }, false));
    const sheet = book.getWorksheet(1)!;
    expect(sheet.getCell("A1").value).toContain("v6");
    const headers = sheet.getRow(5).values as string[];
    for (const header of ["leadTime", "Specification", "clearFields", "Brand Products", "packQuantity"]) expect(headers).not.toContain(header);
    for (const header of ["Lead Time Days", "Pack Unit", "Pack Quantity"]) expect(headers.filter(value => value === header)).toHaveLength(1);
    expect(headers).toEqual(expect.arrayContaining([...MATERIAL_WORKBOOK_TECHNICAL_HEADERS]));
    if (catalogue) {
      setColumn(sheet, "Main Basket", "Interiors");
      setColumn(sheet, "Main Line", "Paint");
    }
    setColumn(sheet, "description", "New paint");
    setColumn(sheet, "Material Row ID", "NEW-local-782");
    setColumn(sheet, "Pack Quantity", 12.5);
    setColumn(sheet, "Material Unit", "Litre");
    setColumn(sheet, "Pack Unit", "Drum");
    book.getWorksheet(MATERIAL_WORKBOOK_SPECIFICATION_SHEET)!.addRow(["NEW-local-782", "Finish", "Matte"]);
    const bytes = () => book.xlsx.writeBuffer().then(value => new Uint8Array(value).slice().buffer);
    const result = catalogue ? await parseMaterialCatalogueBuffer(await bytes()) : await parseMaterialWorkbookBuffer(await bytes());
    expect(result.issues).toEqual([]);
    const rows = result.workbook && ("command" in result.workbook ? result.workbook.command.rows : result.workbook.rows);
    expect(rows?.[0]).toMatchObject({ operation: "add", values: { packQuantityAmount: "12.5", materialUnitName: "Litre", packUnitName: "Drum" }, specificationRows: [{ specification: "Finish", value: "Matte" }] });
    setColumn(sheet, "Pack Quantity", -1);
    expect((catalogue ? await parseMaterialCatalogueBuffer(await bytes()) : await parseMaterialWorkbookBuffer(await bytes())).issues).toContainEqual(expect.objectContaining({ column: "Pack Quantity" }));
    setColumn(sheet, "Pack Quantity", 12.5);
    setColumn(sheet, "Material Unit", "");
    expect((catalogue ? await parseMaterialCatalogueBuffer(await bytes()) : await parseMaterialWorkbookBuffer(await bytes())).issues).toContainEqual(expect.objectContaining({ column: "Material Unit" }));
  });

  it("rejects duplicate local IDs independently of saved IDs", async () => {
    const book = new Workbook();
    await book.xlsx.load(await createMaterialWorkbookBuffer("main-1", { ...revision, items: [] }, false));
    const sheet = book.getWorksheet(1)!;
    setColumn(sheet, "description", "First");
    const duplicate = sheet.addRow(sheet.getRow(6).values);
    duplicate.getCell(3).value = "Second";
    expect((await parse(book)).issues).toContainEqual(expect.objectContaining({ row: 7, column: "Material Row ID", message: expect.stringContaining("only once") }));
  });
});

describe("automatic identifiers", () => {
  it.each([false, true])("accepts blank IDs and copied explicit adds (catalogue: %s)", async catalogue => {
    const book = new Workbook();
    await book.xlsx.load(catalogue ? await createMaterialCatalogueBuffer({ lines: [] }) : await createMaterialWorkbookBuffer("main-1", { ...revision, items: [] }, false));
    const sheet = book.getWorksheet(1)!;
    if (catalogue) {
      setColumn(sheet, "Main Basket", "Interiors");
      setColumn(sheet, "Main Line", "Paint");
    }
    setColumn(sheet, "operation", "add");
    setColumn(sheet, "Material Row ID", "");
    setColumn(sheet, "description", "First new material");
    setColumn(sheet, "Length", 12);
    setColumn(sheet, "Length unit", "mm");
    const second = sheet.addRow(sheet.getRow(6).values);
    const column = (name: string) => (sheet.getRow(5).values as string[]).indexOf(name);
    second.getCell(column("description")).value = "Second new material";
    second.getCell(column("id")).value = "copied-saved-item";
    second.getCell(column("Length")).value = 24;
    second.getCell(column("Material Row ID")).value = "M-001";
    book.getWorksheet(MATERIAL_WORKBOOK_SPECIFICATION_SHEET)!.addRow(["M-001", "Finish", "Matte"]);
    const run = async () => {
      const bytes = new Uint8Array(await book.xlsx.writeBuffer()).slice().buffer;
      return catalogue ? parseMaterialCatalogueBuffer(bytes) : parseMaterialWorkbookBuffer(bytes);
    };
    const result = await run();
    expect(result.issues).toEqual([]);
    const rows = result.workbook && ("command" in result.workbook ? result.workbook.command.rows : result.workbook.rows);
    expect(rows).toHaveLength(2);
    for (const row of rows || []) expect(row).not.toHaveProperty("id");
    expect(rows?.[0]?.specificationRows).toEqual([expect.objectContaining({ specification: "technical.length", value: "12" })]);
    expect(rows?.[1]?.specificationRows).toEqual(expect.arrayContaining([
      expect.objectContaining({ specification: "technical.length", value: "24" }),
      expect.objectContaining({ specification: "Finish", value: "Matte" })
    ]));
    expect(await run()).toEqual(result);
    second.getCell(column("Pack Quantity")).value = 2;
    expect((await run()).issues).toContainEqual(expect.objectContaining({ row: 7, column: "Material Unit" }));
    book.getWorksheet(MATERIAL_WORKBOOK_SPECIFICATION_SHEET)!.addRow(["", "Colour", "Grey"]);
    book.getWorksheet(MATERIAL_WORKBOOK_SPECIFICATION_SHEET)!.addRow(["M-002", "Colour", "Grey"]);
    expect((await run()).issues.filter(issue => issue.column === "Material Row ID")).toHaveLength(2);
  });

  it("ignores copied saved IDs on explicit legacy additions", async () => {
    const book = await workbook();
    book.getWorksheet(1)!.addRow(["add", "saved-item", "New material"]);
    const result = await parse(book);
    expect(result.issues).toEqual([]);
    expect(result.workbook?.command.rows[0]).toEqual({ row: 6, operation: "add", values: { description: "New material" } });
  });
});

 it("allocates deterministic references after reserving every explicit reference", () => {
   const rows = [6, 7, 8].map(row => ({ row, operation: "add" as const, values: {} }));
   const supplied = new Map([["m-001", 8]]);
   const allocated = assignMaterialWorkbookReferences(rows, supplied);
   expect([...allocated]).toEqual([["m-001", 8], ["m-002", 6], ["m-003", 7]]);
   expect(assignMaterialWorkbookReferences(rows, supplied)).toEqual(allocated);
   expect([...supplied]).toEqual([["m-001", 8]]);
 });
