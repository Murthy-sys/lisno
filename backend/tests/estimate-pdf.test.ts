import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import PDFDocument from "pdfkit";
import { describe, expect, it } from "vitest";

import { estimateBuilderSections } from "../../frontend/src/features/leads/estimateBuilderCatalogue.ts";
import { estimatePdfCatalogue } from "../src/domain/estimate-pdf-catalogue.js";
import {
  createEstimatePdfService,
  scaleEstimateTextSize,
  type EstimatePdfInput,
  type EstimatePdfProfile
} from "../src/services/estimate-pdf.service.js";

const backendLogo = readFileSync(
  new URL("../src/assets/lisno-logo.svg", import.meta.url)
);

const fixture: EstimatePdfInput = {
  id: "estimate-pdf-1",
  version: 3,
  status: "sent_to_client",
  propertyType: "residential_apartment",
  subtotal: 9_500,
  gst: 1_710,
  total: 11_210,
  lineItems: [
    {
      catalogueId: "FC01",
      roomName: "Living room",
      specification: "Gypsum plain",
      unit: "sqft",
      rate: 95,
      quantity: 100,
      included: true,
      amount: 9_500
    },
    {
      catalogueId: "FL01",
      roomName: "Guest bedroom",
      specification: "Vitrified tiles 800×800",
      unit: "sqft",
      rate: 180,
      quantity: 120,
      included: false,
      amount: 21_600
    }
  ],
  lead: {
    clientName: "Aurora Homes",
    clientEmail: "projects@aurorahomes.example",
    projectName: "Aurora Villa",
    location: "Bengaluru"
  }
};

async function readPdf(bytes: Buffer) {
  const pdf = await getDocument({
    data: new Uint8Array(bytes),
    standardFontDataUrl: fileURLToPath(
      new URL("../node_modules/pdfjs-dist/standard_fonts/", import.meta.url)
    )
  }).promise;
  const pageTexts: string[] = [];
  const pageDimensions: Array<{ width: number; height: number }> = [];

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 1 });
    pageDimensions.push({ width: viewport.width, height: viewport.height });
    const content = await page.getTextContent();
    pageTexts.push(
      content.items
        .flatMap((item) => ("str" in item ? [item.str] : []))
        .join(" ")
    );
  }

  return {
    pageCount: pdf.numPages,
    pageDimensions,
    pageTexts,
    text: pageTexts.join(" ")
  };
}

it("identifies the saved draft and version inside the customer-facing PDF", async () => {
  const result = await createEstimatePdfService().generate({ ...fixture, status: "draft", version: 12 }, { profile: "compact_client_delivery" });
  const { text } = await readPdf(result.bytes);
  expect(text).toMatch(/Draft/u);
  expect(text).toMatch(/estimate-pdf-1\s*\/\s*v12/u);
});

async function generateWithTextTrace(
  profile: EstimatePdfProfile
): Promise<{
  filename: string;
  bytes: Buffer;
  textSizes: number[];
  textLines: string[];
  imageCalls: unknown[][];
  rotations: unknown[][];
}> {
  const textSizes: number[] = [];
  const textLines: string[] = [];
  const imageCalls: unknown[][] = [];
  const rotations: unknown[][] = [];
  const originalFontSize = PDFDocument.prototype.fontSize;
  const originalText = PDFDocument.prototype.text;
  const originalImage = PDFDocument.prototype.image;
  const originalRotate = PDFDocument.prototype.rotate;

  PDFDocument.prototype.fontSize = function (size: number) {
    textSizes.push(size);
    return originalFontSize.call(this, size);
  };
  PDFDocument.prototype.text = function (text: string, ...args: unknown[]) {
    textLines.push(text);
    return originalText.call(this, text, ...args);
  };
  PDFDocument.prototype.image = function (...args: unknown[]) {
    imageCalls.push(args);
    return originalImage.call(this, ...args);
  };
  PDFDocument.prototype.rotate = function (...args: unknown[]) {
    rotations.push(args);
    return originalRotate.call(this, ...args);
  };

  try {
    const service = createEstimatePdfService({
      now: () => new Date("2026-07-29T12:00:00.000Z"),
      logoSvg: backendLogo
    });
    const result = await service.generate(fixture, { profile });
    return { ...result, textSizes, textLines, imageCalls, rotations };
  } finally {
    PDFDocument.prototype.fontSize = originalFontSize;
    PDFDocument.prototype.text = originalText;
    PDFDocument.prototype.image = originalImage;
    PDFDocument.prototype.rotate = originalRotate;
  }
}

describe("estimate PDF catalogue", () => {
  it("exactly matches every normalized frontend catalogue entry", () => {
    const expectedEntries = estimateBuilderSections.flatMap((section) =>
      section.rows.map((row) => [
        row.id,
        {
          sectionId: section.id,
          sectionLabel: section.label,
          description: row.description.replaceAll("—", "-").replaceAll("–", "-")
        }
      ] as const)
    );
    const expectedIds = expectedEntries.map(([id]) => id);

    expect(new Set(expectedIds).size).toBe(expectedIds.length);
    expect(estimatePdfCatalogue.size).toBe(expectedEntries.length);
    expect([...estimatePdfCatalogue.keys()].sort()).toEqual([...expectedIds].sort());
    for (const [id, expected] of expectedEntries) {
      expect(estimatePdfCatalogue.get(id)).toEqual(expected);
    }
  });
});

describe("estimate PDF service", () => {
  it.each([[1_024, -24, 11_000], [1_052, 48, 11_100], [1_050, -50, 11_000], [1_000, 0, 11_000]])(
    "prints only the saved final rounding adjustment (%i paise GST)", async (gstPaise, roundOffPaise, totalPaise) => {
      const service = createEstimatePdfService({ logoSvg: backendLogo });
      const input = { ...fixture, subtotal: 100, subtotalPaise: 10_000, gst: gstPaise / 100, gstPaise,
        total: totalPaise / 100, totalPaise, roundOffPaise };
      const pdf = await readPdf((await service.generate(input)).bytes);
      if (roundOffPaise) {
        expect(pdf.text).toContain("Round off");
        expect(pdf.text).toContain(`${roundOffPaise < 0 ? "-" : "+"}INR ${(Math.abs(roundOffPaise) / 100).toFixed(2)}`);
        expect(pdf.text.indexOf("Round off")).toBeLessThan(pdf.text.indexOf("Total payable"));
      } else expect(pdf.text).not.toContain("Round off");
      expect(pdf.text).not.toContain("GST @");
      expect(pdf.text).toContain(`INR ${totalPaise / 100}`);
      await expect(service.generate({ ...input, roundOffPaise: roundOffPaise + 1 })).rejects.toThrow("totals do not reconcile");
    });

  it("labels new PMC vendor figures and keeps historical quotations on the saved payable", async () => {
    const service = createEstimatePdfService({ logoSvg: backendLogo });
    const row = { ...fixture.lineItems[0], pricingMode: "pmc" as const, pmcVendorPayable: true as const,
      quantity: 10, rate: 100, ratePaise: 10000, amount: 1000, amountPaise: 100000 };
    const input = { ...fixture, lineItems: [row], subtotal: 1000, gst: 180, total: 1180, subtotalPaise: 100000, gstPaise: 18000, totalPaise: 118000 };
    const current = await readPdf((await service.generate(input)).bytes);
    expect(current.text).toContain("Payable to vendor");
    expect(current.text).toContain("INR 118");
    expect(current.text).toContain("INR 1,180");
    expect(current.text).not.toMatch(/GST @|Subtotal|margin/i);
    const historical = await readPdf((await service.generate({ ...input, lineItems: [{ ...row, pmcVendorPayable: undefined }] })).bytes);
    expect(historical.text).toContain("Total payable");
    expect(historical.text).toContain("INR 1,180");
    expect(historical.text).not.toContain("Payable to vendor");
  });

  it("keeps screen-hidden configured lines and their amounts in both quotation PDF profiles", async () => {
    const service = createEstimatePdfService({ logoSvg: backendLogo });
    const hiddenLine = {
      source: "configuration" as const, modeTier: "premium" as const, clientVisible: false, catalogueId: "hidden-lighting", roomName: "Living room",
      specification: null, unit: "nos", rate: 121.25, ratePaise: 12_125, quantity: 1, included: true,
      amount: 121.25, amountPaise: 12_125, mainBasketId: "lighting", mainBasketName: "Lighting",
      subBasketName: "Decorative fixtures", mainLineName: "Screen-hidden accent lighting",
      estimateNotes: ["Include all mounting accessories in the quotation."]
    };
    const visibleLine = { ...hiddenLine, modeTier: "functional" as const, clientVisible: true, catalogueId: "visible-lighting", mainLineName: "Visible ceiling lighting",
      rate: 70.03, ratePaise: 7_003, amount: 70.03, amountPaise: 7_003, estimateNotes: [] };
    const quoted: EstimatePdfInput = { ...fixture, lineItems: [hiddenLine, visibleLine],
      subtotal: 191.28, subtotalPaise: 19_128, gst: 34.43, gstPaise: 3_443, total: 225.71, totalPaise: 22_571 };
    for (const profile of ["standard", "compact_client_delivery"] as const) {
      const result = await readPdf((await service.generate(quoted, { profile })).bytes);
      expect(result.text).toContain("Screen-hidden accent lighting");
      expect(result.text).toContain("Visible ceiling lighting");
      expect(result.text).toContain("Tier: Premium");
      expect(result.text).toContain("Tier: Functional");
      expect(result.text).toContain("mounting accessories");
      expect(result.text).toContain("INR 143.08");
      expect(result.text).toContain("INR 82.63");
      expect(result.text).not.toContain("GST @");
      expect(result.text).toContain("INR 225.71");
    }
    expect(quoted.lineItems).toHaveLength(2);
    expect(hiddenLine.clientVisible).toBe(false);
  });

  it("renders configured basket and line snapshots and rejects an incomplete selected rate", async () => {
    const service = createEstimatePdfService({ logoSvg: backendLogo });
    const configured: EstimatePdfInput = {
      ...fixture, subtotal: 121.25, gst: 21.83, total: 143.08,
      subtotalPaise: 12_125, gstPaise: 2_183, totalPaise: 14_308,
      lineItems: [{
        source: "configuration", catalogueId: "main-line-lower", roomName: "Living room",
        specification: null, unit: "sqft", rate: 48.5, ratePaise: 4_850,
        quantity: 2.5, included: true, amount: 121.25, amountPaise: 12_125,
        mainBasketId: "basket-lower", mainBasketName: "Original basket",
        subBasketName: "Original child", mainLineName: "Original console",
        estimateNotes: ["This item is subject to availability at the time of procurement.", "Allow servicing access."]
      }]
    };
    const result = await readPdf((await service.generate(configured)).bytes);
    expect(result.text).toContain("Original basket");
    expect(result.text).toContain("Original child");
    expect(result.text).toContain("Original console");
    expect(result.text).toContain("Tier: Signature");
    expect(result.text).toContain("INR 143.08");
    expect(result.text).toContain("subject to availability");
    expect(result.text).toContain("Allow servicing access.");
    await expect(service.generate({ ...configured, lineItems: [{
      ...configured.lineItems[0]!, rate: null, ratePaise: null, amount: null, amountPaise: null
    }] })).rejects.toThrow(/entered rate/u);
  });
  it("renders direct and grouped temporary items with frozen names and exact paise", async () => {
    const service = createEstimatePdfService({ logoSvg: backendLogo });
    const configured: EstimatePdfInput = {
      ...fixture, subtotal: 121.25, gst: 21.83, total: 143.08,
      subtotalPaise: 12_125, gstPaise: 2_183, totalPaise: 14_308,
      lineItems: [
        {
          source: "configuration", itemType: "temporary", catalogueId: "direct-a",
          roomName: "Living room", specification: "Matt protective coating", unit: "nos", quantity: 1,
          rate: 70.03, ratePaise: 7_003, included: true, amount: 70.03, amountPaise: 7_003,
          mainBasketId: "basket-a", mainBasketName: "Painting", subBasketId: null,
          subBasketName: null, mainLineId: "direct-a", mainLineName: "Custom finish"
        },
        {
          source: "configuration", itemType: "temporary", catalogueId: "grouped-b",
          roomName: "Living room", specification: null, unit: "nos", quantity: 1,
          rate: 51.22, ratePaise: 5_122, included: true, amount: 51.22, amountPaise: 5_122,
          mainBasketId: "basket-a", mainBasketName: "Painting", subBasketId: "sub-a",
          subBasketName: "Ceilings", mainLineId: "grouped-b", mainLineName: "Accent coat"
        }
      ]
    };
    const result = await readPdf((await service.generate(configured)).bytes);
    expect(result.text).toContain("Painting");
    expect(result.text).toContain("Custom finish");
    expect(result.text).toContain("Accent coat");
    expect(result.text).toContain("Matt protective coating");
    expect(result.text).not.toMatch(/temporary item|custom item|main line|direct-a|grouped-b/i);
    expect(result.text).toContain("Ceilings");
    expect(result.text).not.toMatch(/null|undefined/u);
    expect(result.text).toContain("INR 143.08");
  });
  it("generates compact client-delivery PDFs with scaled typography only", async () => {
    expect(scaleEstimateTextSize(12, "standard")).toBe(12);
    expect(scaleEstimateTextSize(12, "compact_client_delivery")).toBe(10);
    expect(scaleEstimateTextSize(11, "compact_client_delivery")).toBe(9.5);
    expect(scaleEstimateTextSize(8, "compact_client_delivery")).toBe(7);
    expect(scaleEstimateTextSize(6, "compact_client_delivery")).toBe(7);

    const standard = await generateWithTextTrace("standard");
    const compact = await generateWithTextTrace("compact_client_delivery");
    const standardPdf = await readPdf(standard.bytes);
    const compactPdf = await readPdf(compact.bytes);

    expect(compact.filename).toBe(standard.filename);
    expect(compactPdf.pageCount).toBe(standardPdf.pageCount);
    expect(compactPdf.pageDimensions).toEqual(standardPdf.pageDimensions);
    expect(compactPdf.pageDimensions).toEqual([{ width: 595.28, height: 841.89 }]);
    expect(compactPdf.pageTexts).toEqual(standardPdf.pageTexts);
    expect(compactPdf.text).toContain("False ceiling - main area");
    expect(compactPdf.text).toContain("INR 112.10");
    expect(compactPdf.text).toContain("Total payable");
    expect(compactPdf.text).toContain("INR 11,210");
    expect(compact.textLines).toEqual(standard.textLines);
    expect(compact.imageCalls).toEqual(standard.imageCalls);
    expect(compact.rotations).toEqual(standard.rotations);
    expect(compact.textSizes).toEqual(
      standard.textSizes.map((size) => Math.max(7, Math.round(size * 0.85 * 2) / 2))
    );
  });

  it("uses the exact frontend Lisno logo asset", () => {
    expect(backendLogo).toEqual(
      readFileSync(new URL("../../frontend/public/lisno-logo.svg", import.meta.url))
    );
  });

  it("generates a branded estimate containing only included line items", async () => {
    const service = createEstimatePdfService({
      now: () => new Date("2026-07-29T12:00:00.000Z"),
      logoSvg: backendLogo
    });

    const result = await service.generate(fixture);
    const pdf = await readPdf(result.bytes);

    expect(result.filename).toBe("lisno-aurora-villa-estimate-v3.pdf");
    expect(result.bytes.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.text).toContain("Interior Estimate");
    expect(pdf.text).toContain("Aurora Villa");
    expect(pdf.text).toContain("Aurora Homes");
    expect(pdf.text).toContain("projects@aurorahomes.example");
    expect(pdf.text).toContain("Residential Apartment");
    expect(pdf.text).toContain("estimate-pdf-1 / v3");
    expect(pdf.text).toContain("Sent To Client");
    expect(pdf.text).toContain("29 Jul 2026");
    expect(pdf.text).toContain("False ceiling - main area");
    expect(pdf.text).toContain("Living room");
    expect(pdf.text).toContain("INR 112.1");
    expect(pdf.text).toContain("INR 11,210");
    expect(pdf.text).toContain("Subtotal before GST");
    expect(pdf.text).toContain("GST (18%)");
    expect(pdf.text).not.toContain("GST @");
    expect(pdf.text).toContain("Total payable");
    expect(pdf.text).not.toContain("Valid for 30 days");
    expect(pdf.text).toContain("original quotation for its validity period");
    expect(pdf.text).toContain("Rates are subject to material market changes");
    expect(pdf.text).toContain("Final scope depends on site measurement");
    expect(pdf.text).toContain("Unit rates and amounts include all taxes");
    expect(pdf.text).toContain("Lisno Interiors");
    expect(pdf.text).toContain("Page 1 of");
    expect(pdf.text).not.toContain("Floor finish");
    expect(pdf.text).not.toContain("Guest bedroom");
  });

  it("loads the backend logo asset when no logo override is provided", async () => {
    const service = createEstimatePdfService({
      now: () => new Date("2026-07-29T12:00:00.000Z")
    });

    const result = await service.generate(fixture);

    expect(result.bytes.subarray(0, 5).toString()).toBe("%PDF-");
  });

  it("falls back to the estimate ID when the project name has no safe filename characters", async () => {
    const service = createEstimatePdfService({
      now: () => new Date("2026-07-29T12:00:00.000Z"),
      logoSvg: backendLogo
    });

    const result = await service.generate({
      ...fixture,
      lead: {
        ...fixture.lead,
        projectName: "नमस्ते"
      }
    });

    expect(result.filename).toBe("lisno-estimate-pdf-1-estimate-v3.pdf");
  });

  it("preserves wrapped quantity and financial columns without clipping", async () => {
    const service = createEstimatePdfService({
      now: () => new Date("2026-07-29T12:00:00.000Z"),
      logoSvg: backendLogo
    });
    const result = await service.generate({
      ...fixture,
      lineItems: [
        {
          ...fixture.lineItems[0],
          unit: "square feet measured on finished floor area",
          rate: 123_456_789_012,
          quantity: 12_345.67,
          amount: 10_000_000_000_000
        }
      ]
    });

    const pdf = await readPdf(result.bytes);
    const compactText = pdf.text.replaceAll(" ", "");

    expect(compactText).toContain("squarefeetmeasuredonfinishedfloorarea");
    expect(compactText).toContain("INR1,45,67,90,11,034.16");
    expect(compactText).toContain("INR1,18,00,00,00,00,000");
  });

  it("bounds long overview fields before drawing the line-item table", async () => {
    const repeatedProject = Array.from(
      { length: 90 },
      () => "Aurora exceptionally detailed residence"
    ).join(" ");
    const repeatedClient = Array.from(
      { length: 70 },
      () => "Aurora Homes and Extended Family"
    ).join(" ");
    const repeatedLocation = Array.from(
      { length: 80 },
      () => "Bengaluru Karnataka India"
    ).join(" ");
    const service = createEstimatePdfService({
      now: () => new Date("2026-07-29T12:00:00.000Z"),
      logoSvg: backendLogo
    });

    const result = await service.generate({
      ...fixture,
      lead: {
        ...fixture.lead,
        projectName: repeatedProject,
        clientName: repeatedClient,
        location: repeatedLocation
      }
    });
    const pdf = await readPdf(result.bytes);

    expect(pdf.pageCount).toBe(1);
    expect(pdf.pageTexts[0]).toContain("Interior Estimate");
    expect(pdf.pageTexts[0]).toContain("Description");
    expect(pdf.pageTexts[0]).toContain("False ceiling - main area");
    expect(pdf.pageTexts[0]).toContain("Total payable");
    expect(pdf.pageTexts[0]).toContain("Page 1 of 1");
  });

  it("splits an extreme single row across branded pages with repeated headings", async () => {
    const specification = `${Array.from(
      { length: 160 },
      (_, index) => `handcrafted-detail-${index + 1}`
    ).join(" ")} END-OF-SPECIFICATION`;
    const roomName = `${Array.from(
      { length: 100 },
      (_, index) => `family-room-zone-${index + 1}`
    ).join(" ")} END-OF-ROOM`;
    const service = createEstimatePdfService({
      now: () => new Date("2026-07-29T12:00:00.000Z"),
      logoSvg: backendLogo
    });

    const result = await service.generate({
      ...fixture,
      lineItems: [
        {
          ...fixture.lineItems[0],
          roomName,
          specification
        }
      ]
    });
    const pdf = await readPdf(result.bytes);
    const compactText = pdf.text.replaceAll(" ", "");

    expect(pdf.pageCount).toBeGreaterThan(1);
    expect(compactText.match(/handcrafted-detail-/g)?.length).toBe(160);
    expect(compactText).toContain("END-OF-SPECIFICATION");
    expect(compactText).toContain("END-OF-ROOM");
    for (const pageText of pdf.pageTexts) {
      expect(pageText).toContain("Interior Estimate");
      if (pageText.includes("handcrafted-detail-") || pageText.includes("END-OF-ROOM")) {
        expect(pageText).toContain("False Ceiling");
        for (const heading of ["Description", "Room", "Qty", "Unit rate", "Line total"]) {
          expect(pageText).toContain(heading);
        }
      }
    }
  });

  it("paginates long estimates and repeats table structure on continued pages", async () => {
    const repeatedLines = Array.from({ length: 80 }, (_, index) => ({
      ...fixture.lineItems[0],
      roomName: `Living room ${index + 1}`
    }));
    const longFixture: EstimatePdfInput = {
      ...fixture,
      subtotal: 760_000,
      gst: 136_800,
      total: 896_800,
      lineItems: repeatedLines
    };
    const service = createEstimatePdfService({
      now: () => new Date("2026-07-29T12:00:00.000Z"),
      logoSvg: backendLogo
    });

    const result = await service.generate(longFixture);
    const pdf = await readPdf(result.bytes);

    expect(pdf.pageCount).toBeGreaterThanOrEqual(2);
    const lineItemPages = pdf.pageTexts.filter((pageText) =>
      pageText.includes("Living room")
    );
    expect(lineItemPages.length).toBeGreaterThanOrEqual(2);
    for (const pageText of lineItemPages) {
      expect(pageText).toContain("False Ceiling");
      for (const heading of ["Description", "Room", "Qty", "Unit rate", "Line total"]) {
        expect(pageText).toContain(heading);
      }
    }
    expect(pdf.text).toContain(`Page 1 of ${pdf.pageCount}`);
    expect(pdf.text).toContain(`Page ${pdf.pageCount} of ${pdf.pageCount}`);
  });
});


it("prints frozen dimensions and exact derived precision in both PDF profiles", async () => {
  const service = createEstimatePdfService({ logoSvg: backendLogo });
  const measured: EstimatePdfInput = { ...fixture, subtotal: 1.24, gst: .22, total: 1.46, subtotalPaise: 124, gstPaise: 22, totalPaise: 146,
    lineItems: [{ source: "configuration", catalogueId: "measured", mainLineName: "Measured ceiling", mainBasketName: "Ceilings", roomName: "Hall", specification: null,
      unit: "sqft", uomId: "sqft", uomDecimalScale: 3, quantity: 1.235, included: true, rate: 1, ratePaise: 100, amount: 1.24, amountPaise: 124,
      dimensionsMandatory: true, dimensions: { length: "1.2345", width: "1", height: "9" }, dimensionRule: { formula: "length_width", inputUnit: "ft", quantityUnit: "sq_ft", uomId: "sqft", decimalScale: 3 } }] };
  for (const profile of ["standard", "compact_client_delivery"] as const) {
    const pdf = await readPdf((await service.generate(measured, { profile })).bytes);
    expect(pdf.text).toContain("1.235 sqft");
    expect(pdf.text).toContain("L 1.2345");
    expect(pdf.text.replace(/\s+/g, " ")).toContain("H 9 ft");
    expect(pdf.text).toContain("quantity = L");
    expect(pdf.text).toContain("INR 1.46");
  }
  await expect(service.generate({ ...measured, lineItems: [{ ...measured.lineItems[0]!, quantity: 11.111 }] })).rejects.toThrow("dimensions");
  const inactive = await readPdf((await service.generate({ ...measured, lineItems: [{ ...measured.lineItems[0]!, dimensionsMandatory: false, quantity: 11.111 }] })).bytes);
  expect(inactive.text).toContain("Recorded dimensions");
  expect(inactive.text).toContain("11.111 sqft");
});
