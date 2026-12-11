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
    expect(financial.required).toContain("eligibility");
    expect(financial.required).toContain("mainLinePayments");
    expect(financial.properties.mainLinePayments.$ref).toBe("#/components/schemas/MainLinePayments");
    expect(financial.properties.eligibility.$ref).toBe("#/components/schemas/AwardedPaymentEligibility");
    expect(schemas.AwardedPaymentEligibility.properties.state.enum).toEqual(["eligible", "awaiting_award", "unavailable"]);
    expect(schemas.AwardedPaymentEligibility.properties.availableToSubmitPaise).toMatchObject({ type: "integer", minimum: 0, nullable: true });
    expect(schemas.AwardedPaymentEligibility.properties.lines.items.additionalProperties).toBe(false);
    const read = openApiDocument.paths["/projects/{projectId}/signoff-payments"]?.get;
    expect(JSON.stringify(read?.responses)).toContain("#/components/schemas/SignoffPaymentsRead");
  });
  it("documents exact receipt allocation and unknown historical attribution", () => {
    const schemas = openApiDocument.components.schemas as Record<string, any>;
    expect(schemas.ReceiptAllocation.additionalProperties).toBe(false);
    expect(schemas.ReceiptAllocation.required).toEqual(["estimateId", "estimateVersion", "estimateReviewRoundId", "sourceLineItemKey"]);
    const group = schemas.MainLinePayments.properties.groups.items;
    expect(group.properties.paidPaise).toMatchObject({ type: "integer", nullable: true });
    expect(group.properties.balancePaise).toMatchObject({ type: "integer", nullable: true });
    expect(group.properties.nextPaymentPaise).toMatchObject({ type: "integer", minimum: 0 });
    expect(group.properties.sources.items.properties.allocation.$ref).toBe("#/components/schemas/ReceiptAllocation");
    const post = openApiDocument.paths["/projects/{projectId}/signoff-payments"]?.post as any;
    const body = post.requestBody.content["multipart/form-data"].schema;
    expect(body.properties.allocation).toMatchObject({ type: "string" });
    expect(body.properties.allocation.description).toContain("Required for new receipts");
    expect(body.required).not.toContain("allocation"); // Legacy exact replay still parses.
  });
});
