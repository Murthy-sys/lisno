import { describe, expect, it } from "vitest";
import { openApiDocument } from "../src/openapi.js";

describe("client payment breakdown public contract", () => {
  it("documents recipient amounts without widening the designer receipt-only response", () => {
    const schemas = openApiDocument.components.schemas as Record<string, any>;
    const breakdown = schemas.ClientPaymentBreakdown;
    expect(breakdown.required).toContain("estimateReviewRoundId");
    expect(breakdown.properties.roundOffPaise).toMatchObject({ type: "integer", nullable: true });
    for (const field of ["pmcLisnoPayablePaise", "pmcVendorPayablePaise", "nonPmcLisnoPayablePaise", "lisnoTotalPayablePaise"]) {
      expect(breakdown.properties[field]).toMatchObject({ type: "integer", minimum: 0, nullable: true });
    }
    const [designer, financial] = schemas.SignoffPaymentsRead.anyOf;
    expect(designer.additionalProperties).toBe(false);
    expect(Object.keys(designer.properties)).toEqual(["receiptSubmitted"]);
    expect(financial.required).toContain("paymentBreakdown");
    const read = openApiDocument.paths["/projects/{projectId}/signoff-payments"]?.get;
    expect(JSON.stringify(read?.responses)).toContain("#/components/schemas/SignoffPaymentsRead");
  });
});
