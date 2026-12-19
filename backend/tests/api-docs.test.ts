import SwaggerParser from "@apidevtools/swagger-parser";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { createApp } from "../src/app.js";
import {
  HUMAN_JWT_OPERATION_LIST,
  splitHumanOperationKey
} from "../src/domain/route-operations.js";
import {
  openApiDocument,
  openApiPathForRoute
} from "../src/openapi.js";

const app = createApp({
  auth: {
    jwtSecret: "api-docs-test-secret-with-enough-entropy",
    jwtExpiresInSeconds: 900
  }
});

type OpenApiObject = Record<string, unknown>;

function componentSchemas(): Record<string, OpenApiObject> {
  return openApiDocument.components.schemas as Record<string, OpenApiObject>;
}

describe("OpenAPI and Swagger UI", () => {
  it("documents item scope for operational reads and exact inspection evidence without changing payment scope", () => {
    const paths = openApiDocument.paths as Record<string, Record<string, OpenApiObject>>;
    for (const path of ["/procurement/projects/{projectId}/lifecycle/inspections", "/pm/projects/{projectId}/procurement-lifecycle/inspections",
      "/procurement/projects/{projectId}/lifecycle/reviews/{roundId}"]) {
      expect(paths[path]!.get!.parameters).toEqual(expect.arrayContaining([expect.objectContaining({ name: "scopeId", in: "query" })]));
    }
    expect(paths["/procurement/projects/{projectId}/lifecycle/payments"]!.get!.parameters)
      .not.toEqual(expect.arrayContaining([expect.objectContaining({ name: "scopeId" })]));
    const schemas = componentSchemas();
    expect(schemas.ProcurementInspectionScheduleCommand).toHaveProperty("properties.scopeId");
    expect(schemas.ProcurementLifecycleEvidenceUpload).toHaveProperty("properties.scheduleId");
    expect(schemas.ProcurementLifecycleEvidenceUpload).toHaveProperty("properties.taskId");
  });
  it("documents the Procurement dashboard and inspection schedule", async () => {
    const paths = openApiDocument.paths as Record<string, Record<string, OpenApiObject>>;
    const schemas = componentSchemas();
    expect(paths["/procurement/dashboard"]!.get!)
      .toHaveProperty("responses.2XX.content.application/json.schema.properties.data.$ref", "#/components/schemas/ProcurementProjectsDashboard");
    expect(paths["/procurement/projects/{projectId}/lifecycle/inspection-schedule"]!.post!.requestBody)
      .toHaveProperty("content.application/json.schema.$ref", "#/components/schemas/ProcurementInspectionScheduleCommand");
    expect(schemas.ProcurementProjectsDashboard).toHaveProperty("properties.weeks.minItems", 4);
    expect(schemas.ProcurementProjectsDashboard.required).toEqual(expect.arrayContaining(["summary", "stageDistribution"]));
    expect(schemas.ProcurementProjectsDashboard).toHaveProperty("properties.projects.items.required", expect.arrayContaining(["stageKey"]));
    expect(schemas.ProcurementProjectsDashboard).toHaveProperty("properties.summary.properties.purchaseOrders.minimum", 0);
    expect(schemas.ProcurementProjectsDashboard).toHaveProperty("properties.stageDistribution.items.properties.projectIds.uniqueItems", true);
    expect(schemas.ProcurementProjectsDashboard).toHaveProperty("properties.projects.items.properties.stageKey.enum", expect.arrayContaining(["completed", "procurement_complete", "needs_review", "other"]));
    expect(schemas.ProcurementInspectionScheduleCommand).toHaveProperty("properties.intervalDays.enum", [2, 3]);
    await expect(SwaggerParser.validate({
      openapi: "3.0.3", info: { title: "Procurement dashboard contract", version: "1" }, paths: {},
      components: { schemas: { ProcurementProjectsDashboard: structuredClone(schemas.ProcurementProjectsDashboard) } }
    } as never)).resolves.toMatchObject({ openapi: "3.0.3" });
  });
  it("documents scoped Client signoff evidence uploads and downloads", () => {
    const paths = openApiDocument.paths as Record<string, Record<string, OpenApiObject>>;
    const agreement = paths["/projects/{projectId}/signoff-agreement"]!;
    const payments = paths["/projects/{projectId}/signoff-payments"]!;
    expect(agreement.put).toMatchObject({ "x-lisno-permission": "projects.signoff_agreement.manage",
      requestBody: { content: { "multipart/form-data": { schema: { required: ["file"] } } } } });
    expect(payments.post).toMatchObject({ "x-lisno-permission": "projects.signoff_payments.submit",
      requestBody: { content: { "multipart/form-data": { schema: { required: expect.arrayContaining(["receipt", "amountPaise", "reference"]) } } } } });
    expect(paths["/projects/{projectId}/signoff-payments/{receiptId}/decision"]!.post)
      .toMatchObject({ "x-lisno-permission": "projects.signoff_payments.review" });
    expect(paths["/projects/{projectId}/signoff-agreement/{documentId}/pdf"]!.get)
      .toMatchObject({ "x-lisno-permission": "projects.signoff_agreement.read",
        responses: { "200": { content: { "application/pdf": { schema: { format: "binary" } } } } } });
  });

  it("documents strict versioned timeline configuration without writable derived values", () => {
    const schemas = componentSchemas();
    expect(schemas.UpdateWorkflowTimelines).toMatchObject({ additionalProperties: false,
      required: ["expectedVersion", "bases"], properties: {
        expectedVersion: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER - 1 },
        bases: { minItems: 4, maxItems: 4 }
      } });
    expect(schemas.WorkflowTimelineBase).toMatchObject({ additionalProperties: false,
      required: ["bandId", "designWorkdays", "executionWorkdays"], properties: {
        bandId: { enum: ["below_10_lakh", "10_to_15_lakh", "15_to_20_lakh", "20_to_25_lakh"] },
        designWorkdays: { type: "integer", minimum: 1, maximum: 3650 },
        executionWorkdays: { type: "integer", minimum: 1, maximum: 3650 }
      } });
    expect(schemas.WorkflowTimelineConfiguration).toHaveProperty("properties.matrices");
    const paths = openApiDocument.paths as Record<string, OpenApiObject>;
    expect(paths["/admin/workflow-timelines"]).toHaveProperty("get");
    expect(paths["/admin/workflow-timelines"]).toHaveProperty("put");
  });

  it("documents personal key collection reminders and authoritative colour boundaries", () => {
    const schemas = componentSchemas();
    expect(schemas.KeyCollectionTiming).toMatchObject({ additionalProperties: false,
      properties: { zone: { enum: ["green", "orange", "red"] }, orangeAt: { format: "date-time" },
        redAt: { format: "date-time" }, orangeWarningAt: { format: "date-time" }, redWarningAt: { format: "date-time" } } });
    expect(schemas.DesignerKeyCollectionReminderPage).toMatchObject({
      required: expect.arrayContaining(["serverNow", "urgentCount", "nextRedAt", "items", "pagination"])
    });
    expect(openApiDocument.paths["/designer/key-collection-reminders"]?.get).toMatchObject({
      "x-lisno-permission": "design.key_collection_reminders.read",
      parameters: expect.arrayContaining([expect.objectContaining({ name: "status", schema: { type: "string", enum: ["urgent", "pending"], default: "urgent" } })])
    });
  });
  it("documents specification item Brand prefill as bounded optional lookup metadata", () => {
    const schemas = componentSchemas();
    expect(schemas.KnowledgeSpecificationItemName).toMatchObject({
      additionalProperties: false, required: ["name"],
      properties: { brandPrefill: { $ref: "#/components/schemas/KnowledgeSpecificationBrandPrefill" } }
    });
    expect(schemas.KnowledgeSpecificationBrandPrefill!.oneOf).toEqual([
      expect.objectContaining({ additionalProperties: false, required: ["status", "names"],
        properties: { status: { type: "string", enum: ["ready"] },
          names: { type: "array", maxItems: 200, uniqueItems: true, items: { type: "string", minLength: 1, maxLength: 240 } } } }),
      expect.objectContaining({ additionalProperties: false, required: ["status", "reason"],
        properties: { status: { type: "string", enum: ["unavailable"] },
          reason: { type: "string", enum: ["invalid_source", "too_many_brands"] } } })
    ]);
    expect(openApiDocument.paths["/admin/ai-estimator-knowledge/specification-item-names"]?.get)
      .toMatchObject({ "x-lisno-permission": "ai_estimator_knowledge.configuration.read" });
  });

  it("documents tier description initialization as a strict version-only mutation", () => {
    const schemas = componentSchemas();
    expect(schemas.KnowledgeTierDescriptionInitializationRequest).toMatchObject({
      additionalProperties: false, required: ["expectedVersion", "expectedAggregateVersion"],
      properties: { expectedVersion: { type: "integer", minimum: 1 }, expectedAggregateVersion: { type: "integer", minimum: 1 } }
    });
    expect(Object.keys(schemas.KnowledgeTierDescriptionInitializationRequest!.properties as OpenApiObject))
      .toEqual(["expectedVersion", "expectedAggregateVersion"]);
    expect(schemas.KnowledgeTierDescriptionInitializationResult).toMatchObject({
      additionalProperties: false, required: ["mainLineId", "revisionId", "version", "aggregateVersion", "sourceTier", "copiedTiers"],
      properties: { sourceTier: { nullable: true, enum: ["signature", "premium", "functional", null] }, copiedTiers: { uniqueItems: true, maxItems: 2 } }
    });
    const operation = (openApiDocument.paths as Record<string, Record<string, OpenApiObject>>)
      ["/admin/ai-estimator-knowledge/main-lines/{mainLineId}/revisions/{revisionId}/initialize-tier-descriptions"]!.post!;
    expect(operation).toHaveProperty("requestBody.content.application/json.schema.$ref", "#/components/schemas/KnowledgeTierDescriptionInitializationRequest");
    expect(operation).toHaveProperty("responses.2XX.content.application/json.schema.properties.data.$ref", "#/components/schemas/KnowledgeTierDescriptionInitializationResult");
  });

  it("documents optional resolved tier descriptions as bounded read-only paragraphs", () => {
    const schemas = componentSchemas();
    expect(schemas.EstimatorCatalogueLine!.required).not.toContain("tierDescriptions");
    const descriptions = (schemas.EstimatorCatalogueLine!.properties as OpenApiObject).tierDescriptions as OpenApiObject;
    expect(descriptions).toMatchObject({ type: "object", readOnly: true, additionalProperties: false });
    expect(Object.keys(descriptions.properties as OpenApiObject)).toEqual(["signature", "premium", "functional"]);
    for (const tier of ["signature", "premium", "functional"]) expect(descriptions).toHaveProperty(
      `properties.${tier}`, { type: "string", nullable: true, minLength: 1, maxLength: 4000 }
    );
    expect(descriptions.description).toContain("Independent of specification fallback");
    expect(schemas.ConfiguredEstimateLineInput).not.toHaveProperty("properties.tierDescriptions");
  });

  it("documents optional resolved tier specification names and brands without private Configuration fields", () => {
    const schemas = componentSchemas();
    expect(schemas.EstimatorCatalogueLine!.required).not.toContain("tierDetails");
    const details = (schemas.EstimatorCatalogueLine!.properties as OpenApiObject).tierDetails as OpenApiObject;
    expect(details).toMatchObject({ type: "object", readOnly: true, additionalProperties: false });
    expect(details.description).toContain("an absent or valid empty list can use configured Mode (default) specifications");
    expect(Object.keys(details.properties as OpenApiObject)).toEqual(["signature", "premium", "functional"]);
    for (const tier of ["signature", "premium", "functional"]) expect(details).toHaveProperty(
      `properties.${tier}.$ref`, "#/components/schemas/EstimatorCatalogueTierDetails"
    );
    const tierDetails = schemas.EstimatorCatalogueTierDetails!;
    expect(tierDetails).toMatchObject({ nullable: true, additionalProperties: false, required: ["specifications"] });
    const specification = ((tierDetails.properties as OpenApiObject).specifications as OpenApiObject).items as OpenApiObject;
    expect(specification.additionalProperties).toBe(false);
    expect(Object.keys(specification.properties as OpenApiObject)).toEqual(["id", "name", "brands"]);
    const brand = ((specification.properties as OpenApiObject).brands as OpenApiObject).items as OpenApiObject;
    expect(brand.additionalProperties).toBe(false);
    expect(Object.keys(brand.properties as OpenApiObject)).toEqual(["id", "name"]);
    expect(brand).toHaveProperty("properties.name.nullable", true);
  });

  it("documents versioned Project Manager defaults without exposing unavailable account details", () => {
    const schemas = componentSchemas();
    expect(schemas.ProjectInitiationDefaultsUpdate).toMatchObject({
      additionalProperties: false,
      required: ["expectedVersion", "projectManagerId"],
      properties: { expectedVersion: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER } }
    });
    const [ready, unavailable] = schemas.ProjectInitiationDefaults!.oneOf as OpenApiObject[];
    expect(ready).toHaveProperty("properties.status.enum", ["ready"]);
    expect(ready).toHaveProperty("properties.projectManager.additionalProperties", false);
    expect(ready).toHaveProperty("properties.projectManager.required", ["id", "name"]);
    expect(unavailable).toHaveProperty("properties.status.enum", ["unconfigured", "unavailable"]);
    expect(unavailable).toHaveProperty("properties.projectManager.enum", [null]);
    const paths = openApiDocument.paths as Record<string, Record<string, OpenApiObject>>;
    for (const method of ["get", "put"]) {
      expect(paths["/admin/project-initiation-defaults"]![method]).toHaveProperty(
        "responses.2XX.content.application/json.schema.properties.data.$ref", "#/components/schemas/ProjectInitiationDefaults"
      );
    }
    expect(paths["/admin/project-initiation-defaults"]!.put).toHaveProperty(
      "requestBody.content.application/json.schema.$ref", "#/components/schemas/ProjectInitiationDefaultsUpdate"
    );
  });

  it("documents generated project identity only as read-only response metadata", () => {
    const schemas = componentSchemas();
    for (const name of ["NumberedProjectRead", "DashboardProjectRow", "ProjectStatusSummary", "DesignPlanTask", "ProcurementProject", "ProjectFinanceBucket", "PMProject", "ExecutionProjectMetadata", "ExecutionWork", "EstimateTierChoices", "Quotation"]) {
      expect(schemas[name], name).toHaveProperty("properties.projectNumber.readOnly", true);
      expect(schemas[name], name).toHaveProperty("properties.projectNumber.nullable", true);
    }
    for (const name of ["ConfiguredEstimateLineInput", "PMVendorSuggestionCreate", "PMVendorSuggestionUpdate"]) {
      expect(schemas[name], name).not.toHaveProperty("properties.projectNumber");
    }
    expect(openApiDocument.paths["/projects/{projectId}"]!.get).toHaveProperty("responses.2XX.content.application/json.schema.properties.data.$ref", "#/components/schemas/NumberedProjectRead");
  });
  it("documents optional frozen proposal metadata without changing legacy snapshots", () => {
    const schemas = componentSchemas();
    expect(schemas.ClientEstimateSnapshot).toHaveProperty("properties.proposal.$ref", "#/components/schemas/EstimateProposalMetadata");
    expect(schemas.ClientEstimateSnapshot!.required).not.toContain("proposal");
    expect(schemas.EstimateProposalMetadata).toHaveProperty("properties.templateVersion.enum", ["lisno-proposal-v1", "lisno-proposal-v2"]);
    expect(schemas.EstimateProposalMetadata).toHaveProperty("properties.defaultsVersion.enum", [1, 2]);
    expect(schemas.EstimateProposalMetadata).toHaveProperty("properties.terms.properties.paymentStages.minItems", 5);
    expect(schemas.EstimateProposalMetadata).toHaveProperty("properties.terms.additionalProperties", false);
  });
  it("documents versioned user deletion with a minimal historical-identity-safe result", () => {
    const schemas = componentSchemas();
    expect(schemas.ManagedUserDeletionRequest).toMatchObject({
      additionalProperties: false,
      required: ["version"],
      properties: { version: { type: "integer", minimum: 1 } }
    });
    expect(schemas.ManagedUserDeletionResult!.required).toEqual(["userId", "deletedAt", "version"]);
    expect(Object.keys(schemas.ManagedUserDeletionResult!.properties as OpenApiObject)).toEqual(["userId", "deletedAt", "version"]);
    const operation = openApiDocument.paths["/admin/users/{userId}"]!.delete!;
    expect(operation).toHaveProperty("requestBody.content.application/json.schema.$ref", "#/components/schemas/ManagedUserDeletionRequest");
    expect(operation).toHaveProperty("responses.2XX.content.application/json.schema.properties.data.$ref", "#/components/schemas/ManagedUserDeletionResult");
  });
  it("documents linked-vendor lookup and optional reinstatement availability without changing write bodies", () => {
    const schemas = componentSchemas();
    expect(schemas.PMVendorSuggestion).toHaveProperty("properties.reinstatementAvailability.allOf", [
      { $ref: "#/components/schemas/PMWriteAvailability" }
    ]);
    expect(schemas.PMVendorSuggestion!.required).not.toContain("reinstatementAvailability");
    expect(schemas.PMVendorSuggestion!.required).toEqual(expect.arrayContaining(["canEdit", "bidEligible", "readinessReasons"]));
    expect(schemas.PMVendorCandidatePage!.description).toContain("PM_MAIN_LINE_VENDOR_CONFIGURATION_UNAVAILABLE");
    for (const name of ["PMVendorSuggestionCreate", "PMVendorSuggestionUpdate"]) {
      expect(schemas[name]!.description).toContain("VENDOR_SUGGESTION_VENDOR_NOT_LINKED");
      expect(schemas[name]!.description).toContain("PM_MAIN_LINE_VENDOR_CONFIGURATION_UNAVAILABLE");
      expect(schemas[name]).not.toHaveProperty("properties.reinstatementAvailability");
    }
    expect(schemas.PMVendorSuggestionCreate!.required).toEqual(["expectedSource", "mainLineId", "vendorId", "idempotencyKey"]);
  });
  it("documents server-owned dimension rules, measured quantities and optional legacy defaults", () => {
    const schemas = componentSchemas();
    const overview = (schemas.KnowledgeSectionPayload!.anyOf as OpenApiObject[]).find(entry => (entry.properties as OpenApiObject)?.dimensionsMandatory !== undefined);
    expect(overview).toHaveProperty("properties.dimensionsMandatory", expect.objectContaining({ type: "boolean", default: false }));
    expect(schemas.EstimateDimensions).toHaveProperty("required", ["length", "width", "height"]);
    expect(schemas.EstimateDimensionRule).toHaveProperty("properties.formula.enum", ["length_width"]);
    expect(schemas.EstimateDimensionRule).toHaveProperty("properties.inputUnit.enum", ["ft", "m", "cm", "mm", "in", "yd"]);
    expect(schemas.EstimatorCatalogueLine!.required).toEqual(expect.arrayContaining(["dimensionsMandatory", "dimensionRule"]));
    expect(schemas.ConfiguredEstimateLineInput).toHaveProperty("properties.dimensions.$ref", "#/components/schemas/EstimateDimensions");
    expect(schemas.ConfiguredEstimateLineInput).not.toHaveProperty("properties.dimensionsMandatory");
    expect(schemas.ConfiguredEstimateLineInput).not.toHaveProperty("properties.dimensionRule");
    expect(schemas.ClientEstimateSnapshot).toHaveProperty("properties.lineItems.items.properties.dimensionRule.nullable", true);
  });
  it("documents per-line estimate tiers with independent catalogue pricing and frozen review selection", () => {
    const schemas = componentSchemas();
    expect(schemas.EstimatorCatalogueLine!.required).toEqual(expect.arrayContaining(["applicableTiers", "tierPricing"]));
    expect(schemas.EstimatorCatalogueLine).toHaveProperty("properties.applicableTiers.items.enum", ["signature", "premium", "functional"]);
    expect(schemas.EstimatorCatalogueLine).toHaveProperty("properties.tierPricing.additionalProperties", false);
    for (const tier of ["signature", "premium", "functional"]) expect(schemas.EstimatorCatalogueLine).toHaveProperty(`properties.tierPricing.properties.${tier}.required`, ["modeBaseRatesPaise"]);
    expect(schemas.ConfiguredEstimateLineInput).toHaveProperty("properties.modeTier.default", "signature");
    expect(schemas.ClientEstimateSnapshot).toHaveProperty("properties.lineItems.items.properties.modeTier.enum", ["signature", "premium", "functional"]);
    expect(schemas.ConfiguredEstimateLineInput!.required).not.toContain("modeTier");
  });

  it("documents scoped Mode tiers without accepting whole namespace maps", () => {
    const schemas = componentSchemas();
    const overview = (schemas.KnowledgeSectionPayload!.anyOf as OpenApiObject[]).find(entry => (entry.properties as OpenApiObject)?.applicableTiers !== undefined);
    expect(overview).toHaveProperty("properties.applicableTiers.items.enum", ["signature", "premium", "functional"]);
    expect(overview).toHaveProperty("properties.applicableTiers.uniqueItems", true);
    expect(schemas.KnowledgeSectionUpdateRequest).toHaveProperty("properties.modeTier.default", "signature");
    expect(schemas.KnowledgeSectionEnvelope).toHaveProperty("properties.modeTier.enum", ["signature", "premium", "functional"]);
    expect(schemas.KnowledgeSectionMutationEnvelope).toHaveProperty("properties.modeTier.enum", ["signature", "premium", "functional"]);
    for (const payload of schemas.KnowledgeSectionPayload!.anyOf as OpenApiObject[]) expect(payload).not.toHaveProperty("properties.tierConfigurations");
    const paths = openApiDocument.paths as Record<string, Record<string, OpenApiObject>>;
    const operation = paths["/admin/ai-estimator-knowledge/main-lines/{mainLineId}/revisions/{revisionId}/sections/{sectionKey}"]!.get!;
    expect(operation.parameters).toEqual(expect.arrayContaining([expect.objectContaining({ name: "modeTier", in: "query", required: false })]));
  });

  it("documents Client-screen visibility as Overview configuration and server-owned estimate output", () => {
    const schemas = componentSchemas();
    const overview = (schemas.KnowledgeSectionPayload!.anyOf as OpenApiObject[]).find((entry) =>
      (entry.properties as OpenApiObject)?.clientVisible !== undefined);
    expect(overview).toHaveProperty("properties.clientVisible.type", "boolean");
    expect(overview).toHaveProperty("properties.clientVisible.default", true);
    expect(schemas.EstimatorCatalogueLine).toHaveProperty("properties.clientVisible.readOnly", true);
    expect(schemas.EstimatorCatalogueLine!.required).toContain("clientVisible");
    expect(schemas.ClientEstimateSnapshot).toHaveProperty("properties.lineItems.items.properties.clientVisible.default", true);
    expect(schemas.ConfiguredEstimateLineInput).not.toHaveProperty("properties.clientVisible");
  });
  it("documents optional Overview defaults and required catalogue discovery metadata without changing saved estimate inputs", () => {
    const schemas = componentSchemas();
    const overview = (schemas.KnowledgeSectionPayload!.anyOf as OpenApiObject[]).find((entry) =>
      (entry.properties as OpenApiObject)?.showByDefault !== undefined);
    expect(overview).toHaveProperty("properties.closurePriority.enum", ["P1", "P2", "P3"]);
    expect(overview?.required ?? []).not.toContain("closurePriority");
    expect(overview).toHaveProperty("properties.showByDefault.type", "boolean");
    expect(overview).toHaveProperty("properties.showByDefault.default", false);
    expect(overview?.required ?? []).not.toContain("showByDefault");
    expect(schemas.EstimatorCatalogueLine!.required).toContain("showByDefault");
    expect(schemas.EstimatorCatalogueLine).toHaveProperty("properties.showByDefault", expect.objectContaining({
      type: "boolean", default: false, readOnly: true
    }));
    expect(schemas.ConfiguredEstimateLineInput).not.toHaveProperty("properties.showByDefault");
    expect(schemas.ClientEstimateSnapshot).not.toHaveProperty("properties.lineItems.items.properties.showByDefault");
  });

  it("documents selection-needed metadata only as an optional Overview boolean", () => {
    const schemas = componentSchemas();
    const payloads = schemas.KnowledgeSectionPayload!.anyOf as OpenApiObject[];
    const overview = payloads.find(entry => (entry.properties as OpenApiObject)?.selectionNeeded !== undefined);
    expect(overview).toHaveProperty("additionalProperties", false);
    expect(overview).toHaveProperty("properties.selectionNeeded.type", "boolean");
    expect(overview?.required ?? []).not.toContain("selectionNeeded");
    expect(overview).not.toHaveProperty("properties.selectionNeeded.default");
    expect(overview).not.toHaveProperty("properties.selectionNeeded.nullable");
    expect(payloads.filter(entry => (entry.properties as OpenApiObject)?.selectionNeeded !== undefined)).toHaveLength(1);
    expect(schemas.EstimatorCatalogueLine).not.toHaveProperty("properties.selectionNeeded");
    expect(schemas.ConfiguredEstimateLineInput).not.toHaveProperty("properties.selectionNeeded");
    expect(schemas.ClientEstimateSnapshot).not.toHaveProperty("properties.lineItems.items.properties.selectionNeeded");
  });

  it("documents optional current-line margin application and saved source prices without weakening bulk commands", () => {
    const schemas = componentSchemas();
    expect(schemas.KnowledgeSectionUpdateRequest).toHaveProperty("properties.marginEdits.items.$ref", "#/components/schemas/KnowledgeMarginEditField");
    expect(schemas.KnowledgeSectionUpdateRequest!.required).not.toContain("marginEdits");
    const fieldShapes = schemas.KnowledgeMarginEditField!.oneOf as OpenApiObject[];
    expect(fieldShapes[0]).toHaveProperty("properties.mode.enum", ["pmc", "sub_vendor"]);
    expect(fieldShapes[1]).toHaveProperty("required", ["mode", "component", "key", "bound"]);
    expect(schemas.KnowledgeApplySubBasketMarginsRequest!.required).toEqual(["mode", "versionToken"]);
    expect(schemas.KnowledgeApplySubBasketMarginsRequest).toHaveProperty("properties.targetMainLineId.maxLength", 128);
    expect(schemas.KnowledgeApplySubBasketMarginsRequest!.additionalProperties).toBe(false);
    expect(schemas.KnowledgeSubBasketMarginSummary!.required).not.toContain("sourceConfiguration");
    expect(schemas.KnowledgeSubBasketMarginSummary).toHaveProperty("properties.sourceConfiguration.nullable", true);
    expect(schemas.KnowledgeSubBasketSourceConfiguration!.required).toEqual(["revisionId", "revisionStatus", "itemVersion", "revisionVersion", "sectionVersion", "uom", "modes"]);
    expect(schemas.KnowledgeSubBasketSourceConfiguration).toHaveProperty("properties.modes.required", ["pmc", "sub_vendor", "in_house"]);
    expect(schemas.KnowledgeDefaultModeCalculation!.required).toEqual(["scope", "baseRatePaise", "lowQuantityLimit", "impactBps"]);
    expect(schemas.KnowledgeDefaultModeCalculation).toHaveProperty("properties.impactBps.nullable", true);
    expect(schemas.KnowledgeDefaultModeCalculation).toHaveProperty("properties.component.required", ["id", "basketId", "subBasketId"]);
    expect(schemas.KnowledgeDefaultModeCalculation!.additionalProperties).toBe(false);
  });
  it("documents shared In-house defaults, grouped evidence and per-component impact", () => {
    const schemas = componentSchemas();
    for (const name of ["KnowledgeMarginPreviewInput", "KnowledgeMarginDefaultsInput", "KnowledgeMarginApprovalInput"]) {
      expect(schemas[name]).toHaveProperty("properties.inHouseScope.enum", ["sub_basket"]);
      expect(schemas[name]!.required).not.toContain("inHouseScope");
    }
    expect(schemas.KnowledgeMarginDefault).toHaveProperty("properties.resolution.enum", ["shared", "suggested", "choose", "unset"]);
    expect(schemas.KnowledgeMarginCandidate).toHaveProperty("properties.proposals.items.properties.component");
    expect(schemas.KnowledgeMarginPreview).toHaveProperty("properties.impacts.items.properties.componentChanges.items.properties.previous.items.$ref", "#/components/schemas/KnowledgeMarginObservedPair");
    expect(schemas.KnowledgeMarginObservedPair).toHaveProperty("properties.minimumBps.nullable", true);
    const paths = openApiDocument.paths as Record<string, Record<string, OpenApiObject>>;
    const margin = "/admin/ai-estimator-knowledge/baskets/{basketId}/sub-baskets/{subBasketId}/margins";
    for (const path of [margin, margin + "/matrix"]) expect(paths[path]!.get!.parameters)
      .toEqual(expect.arrayContaining([expect.objectContaining({ name: "inHouseScope", in: "query", required: false })]));
  });
  it("documents vendor-independent proposals and authenticated request filters without loosening legacy creation", () => {
    const schemas = componentSchemas();
    const paths = openApiDocument.paths as Record<string, Record<string, OpenApiObject>>;
    expect(schemas.VendorBasketProposalCreate!.required).toEqual(["name", "idempotencyKey"]);
    expect(schemas.VendorBasketProposalCreate).toHaveProperty("properties.vendorName.nullable", true);
    for (const name of ["VendorBasketProposalSummary", "KnowledgeVendorBasketRequest", "KnowledgeVendorBasketRequestNotification"]) {
      expect(schemas[name]).toHaveProperty("properties.vendorName.nullable", true);
    }
    expect(schemas.KnowledgeVendorBasketRequestCreate!.required).toContain("vendorName");
    expect(schemas.KnowledgeVendorBasketRequestCreate).not.toHaveProperty("properties.vendorName.nullable", true);
    expect(paths["/procurement/vendor-basket-requests/mine"]!.get!.parameters).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: "search", schema: { type: "string", maxLength: 240 } }),
      expect.objectContaining({ name: "status", schema: { type: "string", enum: ["pending", "fulfilled", "rejected"] } }),
      expect.objectContaining({ name: "targetKind", schema: { type: "string", enum: ["new_main_basket", "new_sub_basket"] } })
    ]));
    expect(paths["/procurement/vendor-basket-requests/mine"]!.get!.parameters).not.toEqual(expect.arrayContaining([expect.objectContaining({ name: "requesterId" })]));
  });
  it("documents isolated proposal snapshots, scoped writes and complete publication outcomes", () => {
    const paths = openApiDocument.paths as Record<string, Record<string, OpenApiObject>>;
    const operations = HUMAN_JWT_OPERATION_LIST.filter(operation => /\/(basket-proposals|vendor-basket-proposals)(\/|$)/u.test(operation.key));
    expect(operations).toHaveLength(46);
    for (const operation of operations) {
      const [method, route] = operation.key.split(" ") as [string, string];
      const documented = paths[openApiPathForRoute(route)]![method.toLowerCase()]!;
      expect(documented.security).toEqual([{ bearerAuth: [] }]);
      expect(documented.responses).toHaveProperty("2XX.content.application/json.schema.properties.data.$ref");
      if (method !== "GET") expect(documented.requestBody).toHaveProperty("content.application/json.schema.$ref");
    }
    const procurement = paths["/procurement/vendor-basket-proposals/{proposalId}/main-lines/{mainLineId}/sections/{sectionKey}"]!.put!;
    const admin = paths["/admin/ai-estimator-knowledge/basket-proposals/{proposalId}/decision"]!.post!;
    expect(procurement["x-lisno-permission"]).toBe("procurement.vendor_basket_proposal.update");
    expect(admin["x-lisno-permission"]).toBe("ai_estimator_knowledge.configuration.lifecycle");
    expect(paths["/procurement/vendor-basket-proposals/{proposalId}"]!.get!.parameters).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: "snapshot", schema: expect.objectContaining({ enum: ["current", "submitted", "approved"] }) })
    ]));
    const schemas = componentSchemas();
    expect(schemas.VendorBasketProposalDecisionInput!.required).toContain("expectedRequestVersion");
    expect(schemas.KnowledgeVendorBasketRequest).toHaveProperty("properties.proposalCounts");
    expect(schemas.KnowledgeVendorBasketRequest).not.toHaveProperty("properties.counts");
    expect(schemas.VendorBasketProposalDecision).toHaveProperty("properties.published.required", ["basketId", "subBasketIds", "mainLines", "prices", "sections", "qualityRevisionId"]);
    expect(schemas.VendorBasketProposalResource!.required).not.toContain("editorPayload");
    expect(schemas.VendorBasketProposalResource).toHaveProperty("properties.editorPayload.type", "object");
    expect(schemas.VendorBasketProposalSectionInput).toHaveProperty("properties.applicability.enum", ["configured", "not_applicable", "not_configured"]);
  });

  it("documents versioned hierarchy intake saves under existing scoped permissions", () => {
    const paths = openApiDocument.paths as Record<string, Record<string, OpenApiObject>>;
    for (const [base, permission] of [
      ["/procurement/vendor-basket-proposals", "procurement.vendor_basket_proposal.update"],
      ["/admin/ai-estimator-knowledge/basket-proposals", "ai_estimator_knowledge.configuration.update"]
    ]) {
      const operation = paths[`${base}/{proposalId}/intake`]!.put!;
      expect(operation.security).toEqual([{ bearerAuth: [] }]);
      expect(operation["x-lisno-permission"]).toBe(permission);
      expect(operation.requestBody).toHaveProperty("content.application/json.schema.$ref", "#/components/schemas/VendorBasketProposalIntakeInput");
      expect(operation.responses).toHaveProperty("2XX.content.application/json.schema.properties.data.$ref", "#/components/schemas/VendorBasketProposalDetail");
    }
    const schemas = componentSchemas();
    expect(schemas.VendorBasketProposalIntakeInput!.required).toEqual(expect.arrayContaining(["expectedVersion", "intake"]));
    expect(schemas.VendorBasketProposalIntakeInput!.additionalProperties).toBe(false);
    expect(schemas.VendorBasketProposalIntakeContent!.additionalProperties).toBe(false);
    expect(schemas.VendorBasketProposalIntakeContent).toHaveProperty("properties.mainLines.items.additionalProperties", false);
    expect(schemas.VendorBasketProposalIntakeContent).not.toHaveProperty("properties.mainLines.items.properties.price");
    expect(schemas.VendorBasketProposalSummary).toHaveProperty("properties.requestMode");
    expect(schemas.KnowledgeVendorBasketRequest).toHaveProperty("properties.requestMode");
  });

  it("documents proposal-only UOM and Surface contracts without making new publication fields mandatory", () => {
    const schemas = componentSchemas();
    const paths = openApiDocument.paths as Record<string, Record<string, OpenApiObject>>;
    const shapes = schemas.VendorBasketProposalMasterInput!.oneOf as OpenApiObject[];
    expect(shapes).toHaveLength(2);
    const [uom, surface] = shapes;
    expect(uom!.required).toEqual(["expectedVersion", "name", "decimalScale"]);
    expect(uom).toHaveProperty("properties.decimalScale", { type: "integer", minimum: 0, maximum: 3 });
    expect(surface!.required).toEqual(["expectedVersion", "name"]);
    expect(surface).not.toHaveProperty("properties.decimalScale");
    for (const shape of shapes) {
      expect(shape.additionalProperties).toBe(false);
      expect(shape).toHaveProperty("properties.expectedRequestVersion.minimum", 1);
      for (const field of ["status", "code", "displayOrder", "requesterId", "proposalId"]) {
        expect(shape).not.toHaveProperty(`properties.${field}`);
      }
    }
    expect(schemas.VendorBasketProposalMasterPage).toHaveProperty("properties.items.items.properties.kind.enum", ["uom", "surface"]);
    expect(schemas.VendorBasketProposalMasterPage).toHaveProperty("properties.pagination.properties.limit.maximum", 100);
    expect(schemas.VendorBasketProposalDecision).toHaveProperty("properties.published.properties.masters.items.required", ["kind", "resourceId", "masterId"]);
    expect(schemas.VendorBasketProposalDecision).toHaveProperty("properties.published.required", ["basketId", "subBasketIds", "mainLines", "prices", "sections", "qualityRevisionId"]);
    for (const [base, readPermission, writePermission] of [
      ["/procurement/vendor-basket-proposals", "procurement.vendor_basket_proposal.read", "procurement.vendor_basket_proposal.update"],
      ["/admin/ai-estimator-knowledge/basket-proposals", "ai_estimator_knowledge.configuration.read", "ai_estimator_knowledge.configuration.update"]
    ]) {
      const collection = paths[`${base}/{proposalId}/masters/{masterKind}`]!;
      const resource = paths[`${base}/{proposalId}/masters/{masterKind}/{resourceId}`]!;
      expect(collection.get!["x-lisno-permission"]).toBe(readPermission);
      expect(collection.get!.responses).toHaveProperty("2XX.content.application/json.schema.properties.data.$ref", "#/components/schemas/VendorBasketProposalMasterPage");
      expect(collection.get!.parameters).toEqual(expect.arrayContaining([
        expect.objectContaining({ name: "masterKind", in: "path", required: true, schema: { type: "string", enum: ["uoms", "surfaces"] } }),
        expect.objectContaining({ name: "snapshot", schema: expect.objectContaining({ enum: ["current", "submitted", "approved"] }) }),
        expect.objectContaining({ name: "limit", schema: expect.objectContaining({ maximum: 100 }) }),
        expect.objectContaining({ name: "offset", schema: expect.objectContaining({ minimum: 0 }) })
      ]));
      for (const operation of [collection.post!, resource.patch!]) {
        expect(operation["x-lisno-permission"]).toBe(writePermission);
        expect(operation.requestBody).toHaveProperty("content.application/json.schema.$ref", "#/components/schemas/VendorBasketProposalMasterInput");
        expect(operation.responses).toHaveProperty("2XX.content.application/json.schema.properties.data.$ref", "#/components/schemas/VendorBasketProposalMutation");
      }
      expect(resource.delete!["x-lisno-permission"]).toBe(writePermission);
      expect(resource.delete!.requestBody).toHaveProperty("content.application/json.schema.$ref", "#/components/schemas/VendorBasketProposalVersionInput");
    }
  });

  it("documents recipient-scoped basket alerts and stable request review links", () => {
    const schemas = componentSchemas();
    const paths = openApiDocument.paths as Record<string, Record<string, OpenApiObject>>;
    expect(schemas.KnowledgeVendorBasketRequestNotification!.required).toEqual(expect.arrayContaining(["requestId", "target", "requester", "status", "readAt"]));
    expect(schemas.KnowledgeVendorBasketRequestNotification).not.toHaveProperty("properties.recipientId");
    expect(schemas.KnowledgeVendorBasketRequestNotificationRead).toHaveProperty("additionalProperties", false);
    expect(paths["/admin/ai-estimator-knowledge/basket-request-notifications"]!.get!["x-lisno-permission"]).toBe("ai_estimator_knowledge.configuration.read");
    expect(paths["/admin/ai-estimator-knowledge/basket-requests/{requestId}"]!.get!.responses).toHaveProperty("2XX.content.application/json.schema.properties.data.$ref", "#/components/schemas/KnowledgeVendorBasketRequest");
    expect(paths["/procurement/vendor-basket-proposals/{proposalId}/inherited-quality"]!.get!["x-lisno-permission"]).toBe("procurement.vendor_basket_proposal.read");
  });

  it("documents the personal current-task review separately from scheduled digest acknowledgments", () => {
    const schemas = componentSchemas();
    expect(schemas.CurrentCriticalTaskReview!.required).toEqual(["timezone", "checkedAt", "items", "receipt"]);
    expect(schemas.CurrentCriticalTaskReview).toHaveProperty("properties.receipt.nullable", true);
    expect(schemas.CurrentCriticalTaskReview).toHaveProperty("properties.receipt.required", ["localDate", "acknowledgedAt"]);
    expect(schemas.DailyCriticalAcknowledgment!.required).toEqual(["localDate", "acknowledgedAt"]);
    const paths = openApiDocument.paths as Record<string, Record<string, OpenApiObject>>;
    const current = paths["/daily-critical-tasks/current"]!.get!;
    expect(current.security).toEqual([{ bearerAuth: [] }]);
    expect(current["x-lisno-permission"]).toBe("chat.read");
    expect(current["x-lisno-operation-class"]).toBe("personal");
    expect(current.responses).toHaveProperty("2XX.content.application/json.schema.properties.data.$ref", "#/components/schemas/CurrentCriticalTaskReview");
    expect(paths["/daily-critical-tasks/{localDate}/acknowledgment"]!.put!.responses).toHaveProperty("2XX.content.application/json.schema.properties.data.$ref", "#/components/schemas/DailyCriticalAcknowledgment");
  });

  it("keeps Ask Lisno project listing optional and documents bounded continuation on its existing private route", () => {
    const schemas = componentSchemas();
    expect(schemas.AskLisnoRequest!.required).not.toContain("projectListPage");
    expect(schemas.AskLisnoResponse!.required).not.toContain("projectList");
    expect(schemas.AskLisnoRequest).toHaveProperty("properties.projectListPage.required", ["offset", "version"]);
    expect(schemas.AskLisnoRequest).toHaveProperty("properties.projectListPage.properties.offset", {
      type: "integer", minimum: 0, maximum: 1_000_000, multipleOf: 20
    });
    expect(schemas.AskLisnoProjectList).toHaveProperty("properties.items.maxItems", 20);
    expect(schemas.AskLisnoProjectList).toHaveProperty("properties.nextOffset.nullable", true);
    expect(schemas.AskLisnoProjectList).toHaveProperty("properties.version.pattern", "^[a-f0-9]{64}$");
    const paths = openApiDocument.paths as Record<string, Record<string, OpenApiObject>>;
    expect(paths["/client/ask-lisno"]!.post!["x-lisno-permission"]).toBe("ask_lisno.request");
  });

  it("documents project-scoped execution metadata and isolates current-scope portfolio filtering", () => {
    const schemas = componentSchemas();
    expect(schemas.ExecutionPage!.required).toEqual(expect.arrayContaining(["project", "projectCounts"]));
    expect(schemas.ExecutionPage).toHaveProperty("properties.project.nullable", true);
    expect(schemas.ExecutionPage).toHaveProperty("properties.projectCounts.nullable", true);
    expect(schemas.ExecutionWork!.required).toContain("latestVendorReport");
    expect(schemas.ExecutionVendorReport!.required).toEqual(expect.arrayContaining(["eventId", "executionRound", "reportedAt", "reason", "nextAction"]));
    const paths = openApiDocument.paths as Record<string, Record<string, OpenApiObject>>;
    const queries = (path: string) => paths[path]!.get!.parameters as Array<{name: string; schema: unknown}>;
    expect(queries("/execution/projects")).toContainEqual(expect.objectContaining({name: "projectScope", schema: {type: "string", enum: ["current", "all"], default: "all"}}));
    for (const path of ["/vendor/work/execution", "/projects/{projectId}/execution", "/execution/work/{assignmentId}/history", "/execution/notifications"]) {
      expect(queries(path).some(query => query.name === "projectScope")).toBe(false);
    }
  });

  it("documents the same-project client name in the existing Procurement project list", () => {
    const project = componentSchemas().ProcurementProject!;
    expect(project.required).toContain("clientName");
    expect(project).toHaveProperty("properties.clientName", {
      type: "string", nullable: true,
      description: "Current saved client name for this project; null when no name is recorded."
    });
    const paths = openApiDocument.paths as Record<string, Record<string, OpenApiObject>>;
    const list = paths["/procurement/projects"]!.get!;
    expect(list["x-lisno-permission"]).toBe("procurement.workspace.read");
    expect(list.responses["2XX"].content["application/json"].schema.properties.data.$ref)
      .toBe("#/components/schemas/ProcurementProjectList");
  });

  it("documents the current nullable Main Basket description", () => {
    const basket = componentSchemas().EstimatorCatalogueBasket!;
    expect(basket.required).toContain("description");
    expect(basket).toHaveProperty("properties.description", {
      type: "string", nullable: true,
      description: "Current saved Main Basket description; null when none is stored."
    });
  });

  it("documents optional pricing metadata and nullable current mode base rates", () => {
    const schemas = componentSchemas();
    expect(schemas.EstimatorCatalogueLine!.required).toContain("modeBaseRatesPaise");
    expect(schemas.EstimatorCatalogueLine).toHaveProperty("properties.modeBaseRatesPaise.required", ["pmc", "sub_vendor", "in_house"]);
    for (const mode of ["pmc", "sub_vendor", "in_house"]) {
      expect(schemas.EstimatorCatalogueLine).toHaveProperty(`properties.modeBaseRatesPaise.properties.${mode}`, {
        type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER, nullable: true
      });
    }
    expect(schemas.ConfiguredEstimateLineInput).toHaveProperty("properties.pricingMode.enum", ["pmc", "sub_vendor", "in_house"]);
    expect(schemas.ConfiguredEstimateLineInput).toHaveProperty("properties.rateSource.enum", ["configuration", "manual", "designer_approved"]);
    expect(schemas.ConfiguredEstimateLineInput).toHaveProperty("properties.customCostApproval.required", ["decisionId", "sourceFingerprint"]);
    expect(schemas.ConfiguredEstimateLineInput!.required).not.toContain("pricingMode");
    expect(schemas.ConfiguredEstimateLineInput!.required).not.toContain("rateSource");
    expect(schemas.ClientEstimateSnapshot).toHaveProperty("properties.lineItems.items.properties.pricingMode.enum", ["pmc", "sub_vendor", "in_house"]);
    expect(schemas.ClientEstimateSnapshot).toHaveProperty("properties.lineItems.items.properties.rateSource.enum", ["configuration", "manual", "designer_approved"]);
  });
  it("documents optional bedroom counts and frozen room metadata without requiring them on legacy snapshots", () => {
    const schemas = componentSchemas();
    expect(schemas.EstimateInput!.required).not.toContain("bedroomCount");
    expect(schemas.EstimateInput).toHaveProperty("properties.bedroomCount", {
      type: "integer", minimum: 1, maximum: 50, nullable: true,
      description: expect.stringContaining("Omission preserves a saved count only for an unchanged variable property type")
    });
    expect(schemas.EstimateInput).toHaveProperty("additionalProperties", false);
    expect(schemas.EstimateInput).not.toHaveProperty("properties.propertyType.enum");
    expect(schemas.ClientEstimateSnapshot).toHaveProperty("properties.bedroomCount", { type: "integer", minimum: 0, nullable: true });
    expect(schemas.ClientEstimateSnapshot!.required).not.toContain("bedroomCount");
    expect(schemas.ClientEstimateSnapshot!.required).not.toContain("rooms");
    const paths = openApiDocument.paths as Record<string, Record<string, OpenApiObject>>;
    expect(paths["/leads/{leadId}/estimate"]!.put!.requestBody)
      .toHaveProperty("content.application/json.schema.$ref", "#/components/schemas/EstimateInput");
  });

  it("documents the ready-item catalogue opt-in and mutable-source versions", () => {
    const paths = openApiDocument.paths as Record<string, Record<string, OpenApiObject>>;
    const catalogue = paths["/estimation/catalogue"]!.get!;
    expect(catalogue.parameters).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: "includeReadyNonActive", in: "query",
        schema: expect.objectContaining({ default: "false", enum: ["true", "false"] }) })
    ]));
    const schemas = componentSchemas();
    expect(schemas.EstimatorCatalogueLine!.required).toEqual(expect.arrayContaining([
      "itemStatus", "revisionStatus", "itemVersion", "revisionVersion"
    ]));
    expect(schemas.ConfiguredEstimateLineInput).toHaveProperty("properties.itemVersion.minimum", 1);
    expect(schemas.ConfiguredEstimateLineInput).toHaveProperty("properties.revisionVersion.minimum", 1);
    expect(schemas.ConfiguredEstimateLineInput).toHaveProperty(
      "properties.classification.enum", ["standard", "special"]
    );
    expect(schemas.EstimateInput).toHaveProperty(
      "properties.selectedMainBasketClassifications.items.properties.classification.enum",
      ["standard", "special"]
    );
    expect(schemas.ClientEstimateSnapshot).toHaveProperty(
      "properties.lineItems.items.properties.sourceItemVersion.minimum", 1
    );
    expect(schemas.ClientEstimateSnapshot).toHaveProperty(
      "properties.lineItems.items.properties.classification.enum", ["standard", "special"]
    );
    expect(schemas.ClientEstimateSnapshot).toHaveProperty(
      "properties.selectedMainBasketClassifications.items.required", ["mainBasketId", "classification"]
    );
    const recommendations = paths["/estimation/catalogue/recommendations"]!.get!;
    expect(recommendations["x-lisno-permission"]).toBe("estimation.catalogue.read");
    expect(recommendations.parameters).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: "mainLineIds", in: "query", required: true,
        schema: expect.objectContaining({ minItems: 1, maxItems: 50, uniqueItems: true }) }),
      expect.objectContaining({ name: "includeReadyNonActive", in: "query",
        schema: expect.objectContaining({ default: "false" }) })
    ]));
    expect(recommendations.responses["2XX"].content["application/json"].schema.properties.data.$ref)
      .toBe("#/components/schemas/EstimatorCatalogueRecommendationRead");
    expect(schemas.EstimatorCatalogueRecommendationRule).not.toHaveProperty("properties.targetType");
    expect(schemas.EstimatorCatalogueRecommendationRule!.required).not.toContain("targetDisplay");
    expect(schemas.EstimatorCatalogueRecommendationRule).toHaveProperty("properties.targetDisplay.required", ["name"]);
    expect(schemas.EstimatorCatalogueRecommendationRule).toHaveProperty(
      "properties.targetDisplay.properties.unavailableReason.enum", ["price_not_configured", "configuration_incomplete"]
    );
    expect(schemas.EstimatorCatalogueRecommendationSource).not.toHaveProperty("properties.name");
    expect(schemas.EstimatorCatalogueRecommendationRule!.required).toEqual(expect.arrayContaining([
      "targetRevisionId", "targetRevisionVersion", "targetItemVersion"
    ]));
    expect(schemas.EstimatorCatalogueRecommendationChild!.required).toEqual(expect.arrayContaining([
      "revisionId", "revisionVersion", "itemVersion"
    ]));
  });

  it("documents procurement approval, vendor handoff, Client review and final completion contracts", () => {
    const paths = openApiDocument.paths as Record<string, Record<string, OpenApiObject>>;
    const schemas = componentSchemas();
    const operations = [
      ["/procurement/projects/{projectId}/items/{itemId}", "delete", "procurement.items.manage", "ProjectProcurementRemoval"],
      ["/procurement/projects/{projectId}/purchase-orders/{orderId}/submit", "post", "procurement.purchase_orders.manage", "ProjectPurchaseOrderSubmitInput"],
      ["/procurement/projects/{projectId}/purchase-orders/{orderId}/decision", "post", "procurement.purchase_orders.approve", "ProjectPurchaseOrderDecisionInput"],
      ["/procurement/projects/{projectId}/purchase-order-requests", "post", "procurement.purchase_orders.manage", "ProjectPurchaseOrderRequestSubmit"],
      ["/procurement/projects/{projectId}/purchase-order-requests/quote", "post", "procurement.purchase_orders.manage", "ProjectPurchaseOrderRequestQuoteInput"],
      ["/admin/purchase-order-requests/{requestId}/decision", "post", "procurement.purchase_orders.approve", "ProjectPurchaseOrderRequestDecision"],
      ["/vendor/work/{assignmentId}/progress", "patch", "procurement.vendor_work.update", "VendorWorkProgress"],
      ["/vendor/work/{assignmentId}/submit", "post", "procurement.vendor_work.update", "VendorWorkSubmit"],
      ["/clients/projects/{projectId}/vendor-work-reviews/{reviewId}/decision", "post", "procurement.client_work.decide", "ClientVendorWorkDecision"],
      ["/admin/projects/{projectId}/complete", "post", "procurement.project_completion.decide", "ProjectCompletionInput"]
    ] as const;
    for (const [path, method, permission, requestName] of operations) {
      const operation = paths[path]![method]!;
      expect(operation["x-lisno-permission"]).toBe(permission);
      expect(operation.requestBody.content["application/json"].schema.$ref).toBe(`#/components/schemas/${requestName}`);
      expect(schemas[requestName]!.additionalProperties).toBe(false);
    }
    expect(paths["/vendor/work/{assignmentId}/images"]!.post!.requestBody.content["multipart/form-data"].schema.$ref).toBe("#/components/schemas/VendorWorkImageUpload");
    expect(paths["/procurement/projects/{projectId}/purchase-order-preparation"]!.get!.responses["2XX"].content["application/json"].schema.properties.data.$ref).toBe("#/components/schemas/ProjectPurchaseOrderPreparation");
    expect(paths["/projects/{projectId}/vendor-work/{assignmentId}/images/{imageId}"]!.get!["x-lisno-permission"]).toBe("procurement.vendor_work.media.read");
    expect(paths["/admin/project-completion-tasks"]!.get!["x-lisno-permission"]).toBe("procurement.project_completion.decide");
    expect(schemas.ProjectPurchaseOrderCommitments!.properties.approvedEstimatePaise.description).toContain("before GST");
    expect(schemas.ProjectCompletionSummary!.properties.readyForCompletion).toEqual({ type: "boolean" });
  });
  it("documents the read-only procurement mode preview and its calculation stages", () => {
    const paths = openApiDocument.paths as Record<string, Record<string, OpenApiObject>>;
    const schemas = componentSchemas();
    const preview = paths["/procurement/projects/{projectId}/purchase-order-mode-previews"]!.post!;
    expect(preview["x-lisno-permission"]).toBe("procurement.purchase_orders.manage");
    expect(preview.requestBody.content["application/json"].schema.$ref)
      .toBe("#/components/schemas/ProjectPurchaseOrderModePreviewInput");
    expect(preview.responses["2XX"].content["application/json"].schema.properties.data.$ref)
      .toBe("#/components/schemas/ProjectPurchaseOrderModeDraftPreview");
    expect(schemas.ProjectPurchaseOrderModePreviewInput!.required).toEqual([
      "estimateSource", "sourceLineItemKey", "expectedVersion", "mode", "quantity", "discountBps", "markupBasis"
    ]);
    expect(schemas.ProjectPurchaseOrderModeDecisionSave).toHaveProperty("properties.expectedEstimateSource", schemas.ProjectPurchaseOrderModePreviewInput!.properties.estimateSource);
    expect(schemas.ProjectPurchaseOrderModeDecisionSave).toHaveProperty("properties.expectedRevisionDigest.nullable", true);
    expect(schemas.ProjectPurchaseOrderModeDecisionSave!.required).toContain("expectedEstimateSource");
    expect(schemas.ProjectPurchaseOrderModePreviewInput).toHaveProperty("properties.expectedObservedDigest.pattern", "^[a-f0-9]{64}$");
    expect(schemas.ProjectPurchaseOrderModePreviewInput!.required).not.toContain("expectedObservedDigest");
    expect(schemas.ProjectPurchaseOrderModeDecisionSave).toHaveProperty("properties.recovery.properties.acknowledge.enum", [true]);
    expect(schemas.ProjectPurchaseOrderModeDecisionSave!.required).not.toContain("recovery");
    expect(schemas.ProjectPurchaseOrderModeDecision).toHaveProperty("properties.integrityBasis.$ref", "#/components/schemas/ProjectPurchaseOrderModeIntegrityBasis");
    expect(schemas.ProjectPurchaseOrderModeDecision!.required).not.toContain("integrityBasis");
    expect(schemas.ProjectPurchaseOrderModeResolution).toHaveProperty("properties.integrity.$ref", "#/components/schemas/ProjectPurchaseOrderModeIntegrity");
    expect(schemas.ProjectPurchaseOrderModeResolution!.required).not.toContain("integrity");
    expect(schemas.ProjectPurchaseOrderModeResolution).toHaveProperty("properties.executionPolicy.$ref", "#/components/schemas/ProcurementExecutionPolicy");
    expect(schemas.ProjectPurchaseOrderModeResolution!.required).not.toContain("executionPolicy");
    expect(schemas.ProcurementExecutionPolicy).toHaveProperty("properties.intent.enum", ["pmc", "execution", "unrecorded"]);
    expect(schemas.ProjectPurchaseOrderModeDecision!.required).not.toContain("selectedInHouseComponentIds");
    expect(schemas.ProjectPurchaseOrderModeDecisionSave!.properties).not.toHaveProperty("selectedInHouseComponentIds");
    expect(schemas.ProcurementBasketModeGroup).toHaveProperty("properties.mode.enum", ["in_house", "sub_vendor", "pmc", "execution_pending", "unrecorded"]);
    expect(schemas.ProjectPurchaseOrderModeCalculationStage!.required).toEqual(expect.arrayContaining([
      "baseRatePaise", "baseSubtotalPaise", "lowQuantityLimit", "configuredImpactBps", "thresholdMet",
      "appliedImpactBps", "adjustedUnitRatePaise", "adjustedCostPaise", "marginBps",
      "sellingBeforeDiscountPaise", "discountBasisPaise", "floorSellingPaise", "sellingPaise"
    ]));
  });
  it("documents the participant-only status response without source records", () => {
    const schemas = componentSchemas();
    const paths = openApiDocument.paths as Record<string, Record<string, OpenApiObject>>;
    expect(paths["/projects/{projectId}/status"]!.get!.responses["2XX"].content["application/json"].schema.properties.data.$ref).toBe("#/components/schemas/ProjectStatusSummary");
    expect(schemas.ProjectStatusSummary!.additionalProperties).toBe(false);
    expect(schemas.ProjectStatusSummary!.required).toContain("pendingActions");
    expect(Object.keys(schemas.ProjectPendingAction!.properties.people.items.properties)).toEqual(["id", "name", "role"]);
    for (const field of ["estimate", "total", "proof", "email", "notes"]) expect(schemas.ProjectStatusSummary!.properties).not.toHaveProperty(field);
  });
  it("documents Standard basket cost separately from saved mode and vendor BOQ payloads", () => {
    const schemas = componentSchemas();
    expect(schemas.ProcurementBasketSummary).toHaveProperty("properties.classification.enum", ["standard", "special"]);
    expect(schemas.ProcurementBasketSummary).toHaveProperty("properties.automaticSubVendor.type", "boolean");
    expect(schemas.ProcurementBasketSummary).toHaveProperty("properties.boqReady.type", "boolean");
    expect(schemas.ProcurementBasketSummary).toHaveProperty("properties.standardCost.properties.totalPaise.nullable", true);
    expect(schemas.ProcurementBasketSummary!.required).toContain("standardCost");
    expect(schemas.ProcurementBasketDetail).toHaveProperty("properties.lines.items.properties.standardCost.properties.state.enum",
      ["suggested", "observed_unverified", "saved", "unavailable"]);
    expect(schemas.ProcurementBasketDetail).toHaveProperty("properties.lines.items.properties.standardCost.properties.baseRates.items.properties.ratePaise.type", "integer");
    expect(schemas.ProcurementBasketDetail).toHaveProperty("properties.lines.items.properties.standardCost.properties.baseCostPaise.nullable", true);
    expect(schemas.ProcurementBasketDetail).toHaveProperty("properties.lines.items.properties.baseUnitRatePaise.nullable", true);
    expect(schemas.ProcurementBasketDetail).toHaveProperty("properties.lines.items.properties.projectRate.properties.overridePaise.nullable", true);
    expect(schemas.ProjectPurchaseOrderPreparationEstimateLine).toHaveProperty("properties.projectRate.properties.version.minimum", 0);
    expect(schemas.ProjectPurchaseOrderPreparationEstimateLine).toHaveProperty("properties.mainBasketClassification.enum",
      ["standard", "special"]);
    expect(schemas.ProjectPurchaseOrderPreparationEstimateLine).toHaveProperty("properties.mainBasketClassificationExplicit.type", "boolean");
    expect(schemas.ProjectPurchaseOrderPreparationEstimateLine!.required).toContain("mainBasketClassificationExplicit");
    expect(schemas.ProjectPurchaseOrderPreparationEstimateLine).toHaveProperty("properties.standardSuggestion.properties.preview.$ref",
      "#/components/schemas/ProjectPurchaseOrderModeStandardCostPreview");
    expect(schemas.ProjectPurchaseOrderModeStandardCostPreview!.properties).not.toHaveProperty("sellingPaise");
    expect(schemas.ProjectPurchaseOrderModeResolution!.properties).not.toHaveProperty("standardSuggestion");
    expect(schemas.ProcurementBasketPublicBoq!.properties).not.toHaveProperty("standardCost");
    expect(schemas.ProcurementBasketPublicBoq!.properties).not.toHaveProperty("projectRate");
  });
  it("documents the project-only Base amount write with procurement authorization", () => {
    const paths = openApiDocument.paths as Record<string, Record<string, OpenApiObject>>;
    const schemas = componentSchemas();
    const operation = paths["/procurement/projects/{projectId}/baskets/{basketId}/base-rate"]!.put!;
    expect(operation["x-lisno-permission"]).toBe("procurement.purchase_orders.manage");
    expect(operation.requestBody.content["application/json"].schema.$ref)
      .toBe("#/components/schemas/ProcurementBasketBaseRateSave");
    expect(operation.responses["2XX"].content["application/json"].schema.properties.data.$ref)
      .toBe("#/components/schemas/ProcurementBasketBaseRateSaved");
    expect(schemas.ProcurementBasketBaseRateSave!.required).toContain("expectedPreparationDigest");
    expect(schemas.ProcurementBasketBaseRateSave).toHaveProperty("properties.baseRatePaise.nullable", true);
  });
  it("documents common bidding references with a private provenance boundary", () => {
    const schemas = componentSchemas();
    expect(schemas.ProcurementBiddingBasePublic!.additionalProperties).toBe(false);
    expect(Object.keys(schemas.ProcurementBiddingBasePublic!.properties)).toEqual([
      "version", "mode", "unitRatePaise", "totalPaise", "currency", "quantity", "uomCode"
    ]);
    expect(schemas.ProcurementBiddingBaseReady!.properties).toHaveProperty("provenance");
    const provenance = schemas.ProcurementBiddingBaseReady!.properties.provenance;
    expect(provenance.properties.configurationScope.enum).toEqual(["default"]);
    expect(provenance.required).not.toContain("configurationScope");
    expect(schemas.ProcurementBasketPublicBoq!.properties.lines.items.properties.biddingReference.$ref)
      .toBe("#/components/schemas/ProcurementBiddingBasePublic");
    expect(schemas.ProcurementBasketPublicBoq!.properties.lines.items.required).not.toContain("biddingReference");
    expect(schemas.ProcurementBasketBoqLineInput!.properties).not.toHaveProperty("biddingReference");
  });
  it("documents terms-free BOQ invitations, manual WhatsApp sharing, and optional award line terms", () => {
    const schemas = componentSchemas();
    const paths = openApiDocument.paths as Record<string, Record<string, OpenApiObject>>;
    expect(schemas.ProcurementBasketBoqLineInput!.required).toEqual(["sourceLineItemKey"]);
    expect(schemas.ProcurementBasketPublicBoq!.properties.lines.items.required)
      .not.toContain("scopeType");
    expect(schemas.ProcurementBasketAwardCreate!.required).not.toContain("lineTerms");
    expect(schemas.ProcurementBasketAwardUpdate!.required).not.toContain("lineTerms");
    expect(schemas.ProcurementBasketAwardCreate!.properties.lineTerms.items.required).toEqual(["boqLineId"]);
    const operation = paths["/procurement/projects/{projectId}/baskets/{basketId}/enquiries/{enquiryId}/invitations/{vendorId}/whatsapp-share-intent"]!.post!;
    expect(operation["x-lisno-permission"]).toBe("procurement.purchase_orders.manage");
    expect(operation.responses["2XX"].content["application/json"].schema.properties.data.$ref)
      .toBe("#/components/schemas/ProcurementBasketWhatsAppShareResult");
    expect(schemas.ProcurementBasketWhatsAppShareResult!.required).toContain("expiresAt");
    expect(schemas.ProcurementBasketWhatsAppShareResult)
      .toHaveProperty("properties.expiresAt.format", "date-time");
  });
  it("documents basket-wide sent invitation batches and their per-vendor result", () => {
    const schemas = componentSchemas();
    const paths = openApiDocument.paths as Record<string, Record<string, OpenApiObject>>;
    const root = "/procurement/projects/{projectId}/baskets/{basketId}/enquiries/{enquiryId}/invitation-batches";
    expect(paths[`${root}/preview`]!.post!["x-lisno-permission"]).toBe("procurement.purchase_orders.manage");
    expect(paths[root]!.post!.requestBody.content["application/json"].schema.$ref)
      .toBe("#/components/schemas/ProcurementBasketInvitationBatchSubmitInput");
    expect(paths[root]!.post!.responses["2XX"].content["application/json"].schema.properties.data.$ref)
      .toBe("#/components/schemas/ProcurementBasketInvitationBatchResult");
    expect(schemas.ProcurementBasketVendorSelection!.oneOf).toHaveLength(2);
    expect(schemas.ProcurementBasketInvitationBatchPreview!.required)
      .toContain("requiresReason");
    expect(schemas.ProcurementBasketInvitationBatchResult!.required)
      .toContain("results");
  });
  it("binds Client estimate decisions and PDF downloads to the published review", () => {
    const schemas = componentSchemas();
    const paths = openApiDocument.paths as Record<string, Record<string, OpenApiObject>>;
    expect(paths["/client/estimates/{estimateId}/decision"]!.post!.requestBody.content["application/json"].schema.$ref).toBe("#/components/schemas/ClientEstimateDecisionRequest");
    expect(schemas.ClientEstimateDecisionRequest!.required).toEqual(["decision", "reviewRoundId", "reviewRoundVersion"]);
    expect(schemas.ClientEstimateDecisionRequest!.description).toContain("nonblank trimmed note");
    expect(paths["/client/estimates/{estimateId}/pdf"]!.get!.parameters).toContainEqual(expect.objectContaining({ name: "roundId", in: "query", required: true }));
    expect(paths["/client/estimates"]!.get!.responses["2XX"].content["application/json"].schema.properties.data.$ref).toBe("#/components/schemas/ClientEstimateReviewList");
    expect(schemas.ClientPublishedEstimateReview!.properties).toHaveProperty("snapshot.$ref", "#/components/schemas/ClientEstimateSnapshot");
    expect(schemas.ClientPublishedEstimateReview!.properties).not.toHaveProperty("pdfStorageReference");
    expect(schemas.ClientEstimateSnapshot!.description).toContain("whole-rupee");
  });
  it("documents scoped project search, stable sorting and status counts before status selection", () => {
    const schemas = componentSchemas();
    const paths = openApiDocument.paths as Record<string, Record<string, OpenApiObject>>;
    const operation = paths["/admin/projects"]!.get!;
    expect(operation.parameters).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: "status", in: "query", schema: { type: "string", enum: ["planning", "active", "on_hold", "completed"] } }),
      expect.objectContaining({ name: "search", in: "query", schema: { type: "string", maxLength: 120, default: "" } }),
      expect.objectContaining({ name: "sort", in: "query", schema: { type: "string", enum: ["newest", "name_asc", "name_desc"], default: "newest" } }),
      expect.objectContaining({ name: "limit" }),
      expect.objectContaining({ name: "offset" })
    ]));
    expect(operation.responses["2XX"].content["application/json"].schema.properties.data.$ref).toBe("#/components/schemas/AdminProjectPage");
    expect(schemas.AdminProjectPage!.required).toEqual(["items", "pagination", "statusCounts"]);
    expect(schemas.AdminProjectPage!.properties.statusCounts.$ref).toBe("#/components/schemas/AdminProjectStatusCounts");
    expect(schemas.AdminProjectStatusCounts!.required).toEqual(["all", "planning", "active", "on_hold", "completed"]);
    expect(schemas.AdminProjectStatusCounts!.description).toContain("before the selected status filter");
  });
  it("documents nullable private organization and banking fields with legacy-compatible input", () => {
    const schemas = componentSchemas();
    const input = schemas.KnowledgeVendorProfileInput!;
    expect(input.properties.organizationType).toMatchObject({ type: "string", nullable: true, enum: ["individual", "company", "firm", "associated_person", "huf", "trust", "govt", null] });
    expect(input.required).not.toContain("organizationType");
    expect(input.required).not.toContain("bankAccount");
    expect(input.properties.bankAccount).toMatchObject({ type: "object", nullable: true, additionalProperties: false, required: ["accountHolderName", "bankName", "accountNumber", "ifscCode"] });
    expect(input.properties.bankAccount.properties.accountNumber).toMatchObject({ type: "string", minLength: 1, maxLength: 34, pattern: "^[0-9]{1,34}$" });
    expect(input.properties.bankAccount.properties.ifscCode).toMatchObject({ type: "string", pattern: "^[A-Z]{4}0[A-Z0-9]{6}$" });
    for (const name of ["KnowledgeVendorProfile", "KnowledgeVendorStoredProfile"]) {
      expect(schemas[name]!.required).toEqual(expect.arrayContaining(["organizationType", "bankAccount"]));
      expect(schemas[name]!.properties.bankAccount.required).toContain("branchName");
    }
    expect(schemas.KnowledgeVendorCreateRequest!.description).toContain("requires a non-null organizationType");
    expect(schemas.KnowledgeVendorDetail!.properties.procurementProfile.properties).toHaveProperty("bankAccount");
    for (const name of ["KnowledgeMaster", "KnowledgeVendor", "KnowledgeVendorSummary"]) {
      for (const field of ["organizationType", "bankAccount", "accountHolderName", "bankName", "accountNumber", "ifscCode", "branchName"]) expect(schemas[name]!.properties).not.toHaveProperty(field);
    }
  });
  it("documents optional global vendor overview and safe execution summary without changing other masters", () => {
    const schemas = componentSchemas();
    const paths = openApiDocument.paths as Record<string, Record<string, OpenApiObject>>;
    expect(schemas.KnowledgeVendorSummary!.properties.executionType).toMatchObject({ type: "array", nullable: true, minItems: 1, maxItems: 2, uniqueItems: true, items: { type: "string", enum: ["labor", "material_labour"] } });
    expect(schemas.KnowledgeVendorSummary!.required).toContain("executionType");
    expect(schemas.KnowledgeVendorDirectoryOverview!.properties).toEqual({ totalVendors: { type: "integer", minimum: 0 }, activeVendors: { type: "integer", minimum: 0 }, underReviewVendors: { type: "integer", minimum: 0 }, ratedVendors: { type: "integer", minimum: 0 }, averageKpiScoreBps: { type: "integer", minimum: 0, maximum: 10_000, nullable: true } });
    expect(schemas.KnowledgeVendorPage!.properties.directoryOverview).toEqual({ $ref: "#/components/schemas/KnowledgeVendorDirectoryOverview" });
    expect(schemas.KnowledgeVendorPage!.required).toEqual(["items", "pagination"]);
    expect(schemas.KnowledgeMasterPage!.properties).not.toHaveProperty("directoryOverview");
    expect(paths["/admin/ai-estimator-knowledge/vendors"]!.get!.parameters).toContainEqual(expect.objectContaining({ name: "includeDirectoryOverview", in: "query", required: false, schema: { type: "boolean", default: false } }));
    for (const kind of ["uoms", "taxes", "priorities", "surfaces", "modes"]) expect(paths[`/admin/ai-estimator-knowledge/${kind}`]!.get!.parameters).not.toContainEqual(expect.objectContaining({ name: "includeDirectoryOverview" }));
  });
  it("separates legacy-compatible Execution input from canonical array detail output", () => {
    const schemas = componentSchemas();
    const canonicalSelections = {
      type: "array", nullable: true, minItems: 1, maxItems: 2, uniqueItems: true,
      items: { type: "string", enum: ["labor", "material_labour"] }
    };
    expect(schemas.KnowledgeVendorProfile!.properties.executionType).toMatchObject(canonicalSelections);
    expect(schemas.KnowledgeVendorStoredProfile!.properties.executionType).toMatchObject(canonicalSelections);
    expect(schemas.KnowledgeVendorDetail!.properties.procurementProfile.properties.executionType).toMatchObject(canonicalSelections);
    expect(schemas.KnowledgeVendorProfileInput!.properties.executionType.oneOf).toEqual([
      expect.objectContaining(canonicalSelections),
      expect.objectContaining({ type: "string", enum: ["labor", "material_labour"] })
    ]);
    expect(schemas.KnowledgeVendorProfile!.properties.executionType).not.toHaveProperty("oneOf");
    for (const name of ["KnowledgeVendorCreateRequest", "KnowledgeVendorUpdateRequest"]) {
      expect(schemas[name]!.properties.procurementProfile).toEqual({ $ref: "#/components/schemas/KnowledgeVendorProfileInput" });
    }
  });
  it("documents bounded vendor basket arrays, legacy scalar input, and safe full summaries", () => {
    const schemas = componentSchemas();
    const input = schemas.KnowledgeVendorProfileInput!;
    for (const name of ["KnowledgeVendorProfile", "KnowledgeVendorStoredProfile"]) {
      expect(schemas[name]!.required).toEqual(expect.arrayContaining(["mainBasketIds", "subBasketIds", "mainBasketId", "subBasketId"]));
      expect(schemas[name]!.properties.mainBasketIds).toMatchObject({ type: "array", minItems: 1, maxItems: 100, uniqueItems: true });
      expect(schemas[name]!.properties.subBasketIds).toMatchObject({ type: "array", minItems: 1, maxItems: 500, uniqueItems: true });
    }
    for (const field of ["mainBasketIds", "subBasketIds", "mainBasketId", "subBasketId"]) expect(input.required).not.toContain(field);
    expect(input.allOf).toEqual([{ anyOf: [{ required: ["mainBasketIds", "subBasketIds"] }, { required: ["mainBasketId", "subBasketId"] }] }]);
    const summary = schemas.KnowledgeVendorSummary!;
    expect(summary.required).toEqual(expect.arrayContaining(["mainBaskets", "subBaskets", "mainBasket", "subBasket"]));
    expect(summary.properties.subBaskets.items.properties.basketId).toMatchObject({ type: "string", nullable: true });
    expect(schemas.KnowledgeVendor!.properties).not.toHaveProperty("procurementProfile");
  });
  it("documents role-gated official ratings and minimal public vendor self-assessment contracts", () => {
    const paths = openApiDocument.paths as Record<string, Record<string, OpenApiObject>>;
    const schemas = componentSchemas();
    for (const [key, method, permission, requestSchema] of [
      ["/procurement/vendor-kpis/{vendorId}", "get", "procurement.vendor_kpi.read", null],
      ["/procurement/vendor-kpis/{vendorId}/procurement", "put", "procurement.vendor_kpi.rate", "VendorKpiSaveInput"],
      ["/procurement/vendor-kpis/{vendorId}/requests", "post", "procurement.vendor_kpi.request", "VendorKpiRequestInput"]
    ] as const) {
      const operation = paths[key]![method]!;
      expect(operation.security).toEqual([{ bearerAuth: [] }]);
      expect(operation["x-lisno-permission"]).toBe(permission);
      expect(operation.responses).toHaveProperty("2XX.content.application/json.schema.properties.data.$ref", "#/components/schemas/VendorKpiStaffDetail");
      if (requestSchema) expect(operation.requestBody).toHaveProperty("content.application/json.schema.$ref", `#/components/schemas/${requestSchema}`);
    }
    for (const [key, responseSchema, requestSchema] of [
      ["/vendor-kpi/inspect", "VendorKpiPublicInspection", "VendorKpiPublicInspectInput"],
      ["/vendor-kpi/submit", "VendorKpiSubmissionReceipt", "VendorKpiPublicSubmitInput"]
    ] as const) {
      const operation = paths[key]!.post!;
      expect(operation.security).toEqual([]);
      expect(operation.requestBody).toHaveProperty("content.application/json.schema.$ref", `#/components/schemas/${requestSchema}`);
      expect(operation.responses).toHaveProperty("200.content.application/json.schema.properties.data.$ref", `#/components/schemas/${responseSchema}`);
    }
    expect(Object.keys(schemas.VendorKpiPublicVendor!.properties).sort()).toEqual(["name", "representativeName", "representativePosition", "vendorType", "workProfile"]);
    for (const key of ["code", "mainBasketNames", "subBasketNames", "email", "phoneNumber", "bankAccount", "address", "gstNumber", "msmeCertificate", "token"]) {
      expect(schemas.VendorKpiPublicVendor!.properties).not.toHaveProperty(key);
      expect(schemas.VendorKpiPublicInspection!.properties).not.toHaveProperty(key);
    }
    expect(schemas.VendorKpiCategoryScore!.properties.score).toMatchObject({ type: "integer", minimum: 0, maximum: 100 });
    expect(schemas.KnowledgeVendor!.properties.vendorKpi).toEqual({ $ref: "#/components/schemas/VendorKpiDirectorySummary" });
  });
  it("documents vendor induction authoring, public submission, and the derived status filter", () => {
    const paths = openApiDocument.paths as Record<string, Record<string, OpenApiObject>>;
    const schemas = componentSchemas();
    for (const [key, method, permission, requestSchema] of [
      ["/procurement/vendor-inductions/{vendorId}", "get", "procurement.vendor_induction.read", null],
      ["/procurement/vendor-inductions/{vendorId}/draft", "put", "procurement.vendor_induction.manage", "VendorInductionDraftSaveInput"],
      ["/procurement/vendor-inductions/{vendorId}/publish", "post", "procurement.vendor_induction.manage", "VendorInductionPublishInput"],
      ["/procurement/vendor-inductions/{vendorId}/requests", "post", "procurement.vendor_induction.request", "VendorInductionRequestInput"],
      ["/procurement/vendor-inductions/{vendorId}/reviews", "post", "procurement.vendor_induction.review", "VendorInductionReviewInput"],
      ["/procurement/vendor-inductions/{vendorId}/reopen", "post", "procurement.vendor_induction.review", "VendorInductionReopenInput"]
    ] as const) {
      const operation = paths[key]![method]!;
      expect(operation.security).toEqual([{ bearerAuth: [] }]);
      expect(operation.tags).toEqual(["Vendor induction"]);
      expect(operation["x-lisno-permission"]).toBe(permission);
      expect(operation.responses).toHaveProperty("2XX.content.application/json.schema.properties.data.$ref", "#/components/schemas/VendorInductionStaffDetail");
      if (requestSchema) expect(operation.requestBody).toHaveProperty("content.application/json.schema.$ref", `#/components/schemas/${requestSchema}`);
    }
    for (const [key, responseSchema, requestSchema] of [
      ["/vendor-induction/inspect", "VendorInductionPublicInspection", "VendorInductionPublicInspectInput"],
      ["/vendor-induction/submit", "VendorInductionSubmissionReceipt", "VendorInductionPublicSubmitInput"]
    ] as const) {
      const operation = paths[key]!.post!;
      expect(operation.security).toEqual([]);
      expect(operation.requestBody).toHaveProperty("content.application/json.schema.$ref", `#/components/schemas/${requestSchema}`);
      expect(operation.responses).toHaveProperty("200.content.application/json.schema.properties.data.$ref", `#/components/schemas/${responseSchema}`);
    }
    expect(schemas.VendorInductionQuestion!.properties.enabled).toEqual({ type: "boolean" });
    expect(schemas.VendorInductionSubmission!.properties.questionnaire).toEqual({ $ref: "#/components/schemas/VendorInductionQuestionnaire" });
    expect(schemas.VendorInductionPublicInspection!.properties.vendor).toEqual({ $ref: "#/components/schemas/VendorKpiPublicVendor" });
    expect(JSON.stringify(schemas.VendorInductionPublicInspection)).not.toMatch(/mainBasket|subBasket|bankAccount|aadhar/u);
    const params = paths["/admin/ai-estimator-knowledge/vendors"]!.get!.parameters as OpenApiObject[];
    expect(params.find(param => param.name === "effectiveStatus")?.schema).toEqual({ type: "string", enum: ["active", "under_review", "inactive", "archived"] });
  });
  it("keeps vendor mutation responses compatible with the shared master DTO", () => {
    const paths = openApiDocument.paths as Record<string, Record<string, OpenApiObject>>;
    const schemas = componentSchemas();
    expect(schemas.KnowledgeVendorCreateRequest!.required).toEqual(["name"]);
    expect(schemas.KnowledgeVendorCreateRequest).not.toHaveProperty("anyOf");
    for (const [path, method] of [["/admin/ai-estimator-knowledge/vendors", "post"], ["/admin/ai-estimator-knowledge/vendors/{id}", "patch"]]) {
      expect(paths[path!]![method!]!.responses).toHaveProperty("2XX.content.application/json.schema.properties.data.$ref", "#/components/schemas/KnowledgeMaster");
    }
    expect(schemas.KnowledgeVendor!.required).toContain("procurementSummary");
    expect(schemas.KnowledgeMaster!.required).not.toContain("procurementSummary");
    expect(schemas.KnowledgeVendorDetail!.required).toEqual(expect.arrayContaining(["procurementProfile", "procurementSummary", "geoTaggedPicture", "msmeCertificate"]));
  });
  it("documents conditional vendor registration and private certificate upload/download contracts", () => {
    const schemas = componentSchemas();
    const paths = openApiDocument.paths as Record<string, Record<string, OpenApiObject>>;
    const profile = schemas.KnowledgeVendorProfileInput!;
    expect(profile.properties.gstNumber).toMatchObject({ type: "string", nullable: true });
    expect(profile.required).not.toContain("reference");
    expect(profile.required).not.toContain("supplier");
    for (const name of ["KnowledgeVendorCreateRequest", "KnowledgeVendorUpdateRequest"]) {
      expect(schemas[name]!.properties).toHaveProperty("msmeCertificateUploadId");
      expect(schemas[name]!.properties).toHaveProperty("idempotencyKey");
    }
    for (const [path, permission, required] of [
      ["/admin/ai-estimator-knowledge/vendors/msme-certificate-uploads", "create", ["certificate", "idempotencyKey"]],
      ["/admin/ai-estimator-knowledge/vendors/{id}/msme-certificate-uploads", "update", ["certificate", "idempotencyKey", "expectedVersion"]]
    ] as const) {
      const operation = paths[path]!.post!;
      expect(operation["x-lisno-permission"]).toBe(`procurement.vendor_directory.${permission}`);
      const schemaRef = operation.requestBody.content["multipart/form-data"].schema.$ref as string;
      const upload = schemas[schemaRef.split("/").at(-1)!]!;
      expect(upload.required).toEqual(expect.arrayContaining([...required]));
      expect(upload.properties.certificate).toMatchObject({ type: "string", format: "binary" });
      expect(upload.additionalProperties).toBe(false);
      expect(operation.responses).toHaveProperty("413");
      expect(operation.responses).toHaveProperty("415");
    }
    const download = paths["/admin/ai-estimator-knowledge/vendors/{id}/msme-certificate"]!.get!;
    expect(download["x-lisno-permission"]).toBe("procurement.vendor_directory.read");
    expect(Object.keys(download.responses["200"].content).sort()).toEqual(["application/pdf", "image/jpeg", "image/png", "image/webp"]);
    expect(download.responses["200"].description).toMatch(/no-store/);
    expect(paths["/admin/ai-estimator-knowledge/vendors/msme-certificate-upload-policy"]!.get!["x-lisno-permission"]).toBe("procurement.vendor_directory.read");
    for (const name of ["KnowledgeMaster", "KnowledgeVendor", "KnowledgeVendorSummary"]) {
      for (const key of ["gstNumber", "procurementProfile", "msmeCertificate", "msmeCertificateUploadId", "storageReference", "sha256"]) expect(schemas[name]!.properties).not.toHaveProperty(key);
    }
  });
  it("documents request-scoped plan replacement uploads with their exact multipart and response contract", () => {
    const paths = openApiDocument.paths as Record<string, Record<string, OpenApiObject>>;
    const operation = paths["/estimate-plan-change-requests/{requestId}/replacement-upload"]!.post!;
    expect(operation).toMatchObject({
      summary: "Upload revised pages for an open Client plan-change request",
      "x-lisno-permission": "estimation.drawing.replace",
      "x-lisno-operation-class": "personal",
      "x-lisno-super-admin-behavior": "deny_personal"
    });
    expect(operation.requestBody).toHaveProperty(
      "content.multipart/form-data.schema.$ref",
      "#/components/schemas/PlanRequestReplacementUploadRequest"
    );
    expect(operation.responses).toHaveProperty(
      "2XX.content.application/json.schema.properties.data.$ref",
      "#/components/schemas/EstimateDesignUpload"
    );
    expect(componentSchemas().PlanRequestReplacementUploadRequest).toMatchObject({
      additionalProperties: false,
      required: ["file", "version", "idempotencyKey"],
      properties: {
        file: { type: "string", format: "binary" },
        version: { type: "integer", minimum: 1 },
        idempotencyKey: { type: "string", minLength: 8, maxLength: 128 }
      }
    });
    expect(componentSchemas().EstimateDesignUpload!.required).toEqual(
      expect.arrayContaining(["purpose", "requestReplacement"])
    );
    expect(componentSchemas().EstimateDesignUpload).toHaveProperty(
      "properties.requestReplacement.properties.matches.items.required",
      ["drawingId", "requestedRevisionId", "detectedTitle", "resultRevisionId", "matchReason", "pageNumber"]
    );
  });

  it("documents scoped vendor suggestions, request replay and role-aware official KPI", () => {
    const paths = openApiDocument.paths as Record<string, Record<string, OpenApiObject>>;
    const route = paths["/procurement/projects/{projectId}/vendor-suggestions"]!;
    expect(route.post!.responses).toHaveProperty("200");
    expect(route.post!.responses).toHaveProperty("201");
    expect(route.get!.parameters).toEqual(expect.arrayContaining([expect.objectContaining({ name: "limit" }), expect.objectContaining({ name: "offset" })]));
    const schemas = componentSchemas();
    expect(schemas.VendorSuggestionCreate!.required).toEqual(["estimateId", "estimateVersion", "designPlanVersion", "vendorId", "idempotencyKey"]);
    expect(schemas.VendorSuggestionUpdate!.required).toEqual(["expectedVersion", "note", "status"]);
    expect(schemas.ProjectVendorSuggestion).toHaveProperty("properties.kpi.properties.status.enum", ["not_available", "not_rated", "rated"]);
    expect(schemas.ProjectVendorSuggestion).toHaveProperty("properties.kpi.properties.score", expect.objectContaining({ type: "number", minimum: 0, maximum: 100, nullable: true }));
    expect(schemas.VendorSuggestionPage).toHaveProperty("properties.performance.properties.recommendations.maxItems", 0);
  });
  it("documents scoped reusable UOM creation and immutable furniture unit snapshots", () => {
    const paths = openApiDocument.paths as Record<string, Record<string, OpenApiObject>>;
    const route = paths["/projects/{projectId}/design-workflow/furniture-uoms"]!;
    expect(route.get!.security).toEqual([{ bearerAuth: [] }]);
    expect(route.post!.requestBody).toHaveProperty("content.application/json.schema.$ref", "#/components/schemas/FurnitureUomCreate");
    expect(route.post!.responses).toHaveProperty("200");
    expect(route.post!.responses).toHaveProperty("201");
    const schemas = componentSchemas();
    expect(schemas.FurnitureUomCreate).toMatchObject({ additionalProperties: false, required: ["code", "name"], properties: { decimalScale: { type: "integer", minimum: 0, maximum: 3, default: 3 } } });
    expect(schemas.FurnitureUomOption!.required).toEqual(["id", "code", "name", "decimalScale"]);
    expect(schemas.FurniturePhysicalDimensionItem!.properties).toMatchObject({ uomId: { type: "string" }, uomName: { type: "string" }, unit: { type: "string" } });
    expect((schemas.FurniturePhysicalDimensionItem!.properties as Record<string, OpenApiObject>).unit).not.toHaveProperty("enum");
    expect(schemas.FurniturePhysicalDimensionItem!.required).not.toContain("uomId");
    expect((schemas.DesignWorkflowActionRequest!.properties as Record<string, OpenApiObject>).data!.description).toContain("uomId");
  });
  it("documents actual point counts separately from dimensional measurements", () => {
    const schemas = componentSchemas();
    expect(schemas.FurnitureDimensionItem!.oneOf).toEqual([{ $ref: "#/components/schemas/FurniturePhysicalDimensionItem" }, { $ref: "#/components/schemas/FurnitureCountItem" }]);
    expect(schemas.FurnitureCountItem).toMatchObject({ additionalProperties: false, required: ["id", "name", "measurementType", "quantity", "unit"], properties: { measurementType: { enum: ["count"] }, quantity: { type: "integer", minimum: 1, maximum: Number.MAX_SAFE_INTEGER } } });
    expect(schemas.FurnitureCountItem!.properties).not.toHaveProperty("length");
    expect(schemas.FurniturePhysicalDimensionItem!.required).not.toContain("height");
    expect(schemas.FurniturePhysicalDimensionItem!.required).toEqual(["id", "name", "length", "width", "unit"]);
    expect(schemas.DesignWorkflow).toHaveProperty("properties.furnitureRooms.items.properties.estimateItems.items.properties.measurementType.enum", ["count", "dimensions"]);
    expect(schemas.DesignWorkflow).toHaveProperty("properties.furnitureRooms.items.properties.estimateItems.items.properties.quantity", {
      type: "number", minimum: 0, description: "Approved estimate reference quantity. Positive-value items remain available for measurements when this quantity is zero; exact zero-value items are excluded."
    });
  });
  it("documents optional read-only estimated room dimensions in feet", () => {
    const room = (componentSchemas().DesignWorkflow!.properties as Record<string, OpenApiObject>).furnitureRooms!.items! as OpenApiObject;
    expect(room.required).toEqual(["id", "name", "estimateItems"]);
    expect(room.properties).toHaveProperty("estimateDimensions.required", ["lengthFt", "widthFt"]);
    expect(room.properties).toHaveProperty("estimateDimensions.properties.lengthFt", { type: "number", minimum: 0, exclusiveMinimum: true });
    expect(room.properties).toHaveProperty("estimateDimensions.properties.widthFt", { type: "number", minimum: 0, exclusiveMinimum: true });
  });
  it("documents the fail-closed Estimate approval visibility status on design workflow reads", () => {
    const schema = componentSchemas().DesignWorkflow!;
    expect(schema.required).not.toContain("estimateApprovalStatus");
    expect(schema).toHaveProperty("properties.estimateApprovalStatus", {
      type: "string",
      enum: ["approved", "awaiting_approval", "source_issue"],
      description: expect.stringContaining("project-linked approved Estimate source")
    });
  });
  it("documents combined furniture requirements, exact review tokens and pre-acceptance Designer UOM creation", () => {
    const schemas = componentSchemas();
    expect(schemas.DesignWorkflowStage).toHaveProperty("properties.operational.properties.furniture.properties.requirementsSubmissionEventId.type", "string");
    const description = (schemas.DesignWorkflowActionRequest!.properties as Record<string, OpenApiObject>).data!.description;
    expect(description).toContain("Combined furniture_accept and furniture_scope_return require {submissionEventId}");
    expect(description).toContain("dimensions: [{roomId, items:");
    expect(description).toContain("{resolveReturnedZeroValueRoomIds: [roomId]}");
    expect(schemas.FurnitureUomCreate!.description).toContain("eligible Designer furniture scope declaration/edit");
  });
  it("documents mandatory kickoff actions without exposing the retired skip", () => {
    const action = (componentSchemas().DesignWorkflowActionRequest!.properties as Record<string, OpenApiObject>).action!;
    expect(action.enum).toEqual(expect.arrayContaining(["client_kickoff_request", "client_kickoff_schedule", "client_kickoff_complete"]));
    expect(action.enum).not.toContain("client_kickoff_not_required");
  });
  it("documents direct measurement media and authenticated individual downloads with an optional sketch", () => {
    const paths = openApiDocument.paths as Record<string, Record<string, OpenApiObject>>;
    expect(paths["/projects/{projectId}/design-workflow/actions"]!.post!.requestBody).toHaveProperty("content.multipart/form-data.schema.$ref", "#/components/schemas/DesignWorkflowActionRequest");
    expect(componentSchemas().DesignWorkflowActionRequest!.properties).toMatchObject({
      mediaFiles: { type: "array", items: { type: "string", format: "binary" } },
      file: { description: expect.stringContaining("measurement sketch is optional") }
    });
    expect(componentSchemas().DesignWorkflowActionRequest!.required).not.toContain("file");
    expect((componentSchemas().DesignWorkflowActionRequest!.properties as Record<string, OpenApiObject>).mediaFiles).not.toHaveProperty("maxItems");
    expect(paths["/projects/{projectId}/design-workflow/history/{eventId}/media/{mediaId}"]!.get).toMatchObject({
      security: [{ bearerAuth: [] }], parameters: expect.arrayContaining([expect.objectContaining({ name: "mediaId", in: "path", required: true })])
    });
  });

  it("documents project items, saved vendors, unit prices, bounded search and CAS updates", () => {
    const paths = openApiDocument.paths as Record<string, Record<string, OpenApiObject>>;
    expect(paths["/procurement/projects/{projectId}/items"]!.get!.parameters).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: "q", schema: { type: "string", maxLength: 100 } }),
      expect.objectContaining({ name: "limit", schema: { type: "integer", minimum: 1, maximum: 100, default: 20 } }),
      expect.objectContaining({ name: "offset" }),
      ...["estimateId", "estimateVersion", "sourceLineItemKey", "unassigned"].map((name) => expect.objectContaining({ name }))
    ]));
    expect(paths["/procurement/projects/{projectId}/items"]!.post!.requestBody).toHaveProperty("content.application/json.schema.$ref", "#/components/schemas/ProjectProcurementCreate");
    expect(paths["/procurement/projects/{projectId}/items/{itemId}"]!.patch!.requestBody).toHaveProperty("content.application/json.schema.$ref", "#/components/schemas/ProjectProcurementUpdate");
    expect(componentSchemas().ProjectProcurementCreate).toMatchObject({ additionalProperties: false, required: ["itemName", "brand", "uomId", "pricePaise", "plannedOrderQuantityMilliUnits", "estimateId", "estimateVersion", "sourceLineItemKey"] });
    expect(componentSchemas().ProjectProcurementUpdate!.required).toContain("expectedVersion");
    expect(componentSchemas().ProjectProcurementItem!.required).toEqual(expect.arrayContaining(["projectId", "uom", "vendor", "estimateSource"]));
    expect(componentSchemas().ProjectProcurementCreate!.properties).toHaveProperty("vendorId", expect.objectContaining({ nullable: true, default: null }));
    expect(paths["/procurement/vendors"]!.post!.requestBody).toHaveProperty("content.application/json.schema.$ref", "#/components/schemas/ProcurementVendorCreate");
    expect(paths["/procurement/vendors"]!.get!.parameters).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: "q" }),
      expect.objectContaining({ name: "effectiveStatus", schema: { type: "string", enum: ["active"] } }),
      expect.objectContaining({ name: "limit" }), expect.objectContaining({ name: "offset" })
    ]));
    expect(componentSchemas().ProjectProcurementItem!.properties).not.toHaveProperty("createdById");
    expect(componentSchemas().ProjectProcurementItem!.properties).toHaveProperty("pricePaise", expect.objectContaining({ type: "integer", minimum: 1, maximum: 9_000_000_000_000 }));
  });
  it("documents bounded typing updates separately from durable message events", () => {
    const paths = openApiDocument.paths as Record<string, Record<string, OpenApiObject>>;
    expect(paths["/projects/{projectId}/chat/typing"]!.put!.requestBody).toHaveProperty("content.application/json.schema.$ref", "#/components/schemas/ChatTypingRequest");
    expect(componentSchemas().ChatTypingRequest).toMatchObject({ additionalProperties: false, required: ["composerId", "sequence", "typing"] });
    expect(componentSchemas().ChatTypingRequest!.properties).not.toHaveProperty("name");
    expect(componentSchemas().ChatTypingRequest!.properties).not.toHaveProperty("body");
    expect(componentSchemas().ChatTypingSnapshot!.properties).not.toHaveProperty("cursor");
    const events = paths["/projects/{projectId}/chat/events"]!.get!.responses as Record<string, {description: string}>;
    expect(events["200"].description).toContain("never advances the replay cursor");
  });
  it("documents staged attachment upload, private media and attachment-only messages", () => {
    const paths = openApiDocument.paths as Record<string, Record<string, OpenApiObject>>;
    const upload = paths["/projects/{projectId}/chat/attachments"]!.post!;
    expect(upload.parameters).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: "uploadId", in: "query", required: true }),
      expect.objectContaining({ name: "sizeBytes", in: "query", required: true })
    ]));
    expect(upload.requestBody).toHaveProperty("content.multipart/form-data");
    expect(paths["/projects/{projectId}/chat/attachments/{attachmentId}/preview"]!.get!.responses).toHaveProperty("200");
    expect(componentSchemas().ChatSendRequest!.properties).toMatchObject({ body: { maxLength: 4000 }, attachmentIds: { uniqueItems: true, maxItems: 10 } });
    expect(componentSchemas().ChatAttachment!.properties).not.toHaveProperty("storageRef");
  });
  it("is a structurally valid OpenAPI document with resolvable references", async () => {
    await expect(
      SwaggerParser.validate(structuredClone(openApiDocument) as never)
    ).resolves.toMatchObject({ openapi: "3.0.3" });
  });

  it("documents Sales project initiation and safe bounded Sales Manager options", () => {
    const schemas = componentSchemas();
    const initiation = schemas.AdminProjectInitiationRequest!;
    expect(initiation.required).not.toContain("estimatorId");
    expect(initiation.required).not.toContain("location");
    expect(initiation.required).not.toContain("budgetMin");
    expect(initiation.required).not.toContain("budgetMax");
    expect(initiation.required).not.toContain("source");
    expect(initiation.required).toEqual(expect.arrayContaining(["leadTemperature", "nextActionType", "nextActionAt"]));
    expect(initiation.properties).not.toHaveProperty("nextAction");
    expect(initiation.properties).not.toHaveProperty("floorPlan");
    expect(initiation.properties).toMatchObject({
      leadTemperature: { enum: ["hot", "warm", "cold"] }, nextActionType: { enum: ["call", "site_visit", "design_meeting"] },
      siteAddress: { maxLength: 300, nullable: true }, builder: { maxLength: 200, nullable: true },
      areaSqft: { type: "integer", minimum: 100, maximum: 50000, nullable: true }, possessionDate: { format: "date", nullable: true },
      roomsInScope: { uniqueItems: true, maxItems: 14 }, decisionMakers: { maxLength: 300 }, referredByName: { maxLength: 120 },
      budgetBand: { enum: expect.arrayContaining(["20_30l", null]) }
    });
    for (const name of ["ProjectIntakeRecord", "AdminProjectSummary"]) {
      expect(schemas[name]!.properties).toMatchObject({ floorPlan: { nullable: true, readOnly: true }, builder: { nullable: true }, leadTemperature: { nullable: true } });
    }
    expect(JSON.stringify(schemas.LeadFloorPlanSummary)).not.toMatch(/storageKey|uploadedById/);
    expect(schemas.LeadUpdateInput!.properties).toMatchObject({ leadTemperature: { enum: ["hot", "warm", "cold"] }, roomsInScope: { nullable: true } });
    expect(schemas.LeadUpdateInput!.properties).not.toHaveProperty("floorPlan");
    expect(initiation.properties).toMatchObject({
      nativePlace: { maxLength: 120, nullable: true },
      tentativeBudget: { maxLength: 200, nullable: true }, closureTentativeDate: { format: "date", nullable: true },
      category: { enum: ["self_use", "rental", null] },
      languagesKnown: { uniqueItems: true, maxItems: 23, items: { enum: expect.arrayContaining(["english", "hindi", "tamil"]) } },
      preferredLanguage: { nullable: true, enum: expect.arrayContaining(["english", null]) }
    });
    expect(schemas.ProjectIntakeRecord!.properties).toHaveProperty("closureTentativeDate.format", "date");
    expect(initiation.properties).toMatchObject({
      source: { type: "string", minLength: 1, maxLength: 200 },
      location: { type: "string", minLength: 1 },
      budgetMin: { type: "number", minimum: 0 },
      budgetMax: { type: "number", minimum: 0 }
    });
    expect(initiation.properties).toMatchObject({
      estimatorId: { type: "string", description: expect.stringContaining("Required for Sales Manager") },
      salesManagerId: { type: "string", description: expect.stringContaining("Optional legacy Sales Manager oversight for Sales") },
      projectManagerDefaultVersion: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER }
    });
    expect(initiation.required).not.toContain("salesManagerId");
    expect(initiation.required).not.toContain("projectManagerDefaultVersion");
    expect(initiation.properties).not.toHaveProperty("projectManagerId");
    const paths = openApiDocument.paths as Record<string, Record<string, OpenApiObject>>;
    const options = paths["/admin/sales-managers"]!.get!;
    expect(options.parameters).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: "search", schema: { type: "string", maxLength: 100, default: "" } }),
      expect.objectContaining({ name: "limit", schema: { type: "integer", minimum: 1, maximum: 50, default: 20 } }),
      expect.objectContaining({ name: "offset", schema: { type: "integer", minimum: 0, default: 0 } })
    ]));
    const properties = schemas.SalesManagerOptionPage!.properties as Record<string, OpenApiObject>;
    const item = properties.items!.items as OpenApiObject;
    expect(item.additionalProperties).toBe(false);
    expect(Object.keys(item.properties as OpenApiObject)).toEqual(["id", "name", "email", "title"]);
  });

  it("documents saved PMC/Lisno ranges and their single selected-rate previews", () => {
    const schemas = componentSchemas();
    const alternatives = schemas.KnowledgeSectionPayload!.anyOf as OpenApiObject[];
    const advanced = alternatives.find((schema) => String(schema.description).startsWith("advanced section"))!;
    const properties = advanced.properties as Record<string, OpenApiObject>;
    expect(properties.subVendorMarginBps).toMatchObject({ type: "integer", minimum: 0, maximum: 9_500, multipleOf: 500, nullable: true,
      description: expect.stringContaining("Maximum Lisno margin") });
    expect(properties.subVendorMinimumMarginBps).toMatchObject({ type: "integer", minimum: 0, maximum: 9_500, multipleOf: 500, nullable: true,
      description: expect.stringContaining("explicit null never inherits") });
    expect(properties.pmcMarginBps).toMatchObject({ type: "integer", minimum: 1_000, maximum: 2_000, nullable: true,
      description: expect.stringContaining("Maximum PMC margin") });
    expect(properties.pmcMinimumMarginBps).toMatchObject({ type: "integer", minimum: 1_000, maximum: 2_000, nullable: true,
      description: expect.stringContaining("explicit null never inherits") });
    expect(schemas.KnowledgeSubVendorCalculationSettings).toMatchObject({
      additionalProperties: false, description: expect.stringContaining("one selected rate"),
      required: ["baseRatePaise", "lowQuantityLimit", "subVendorMarginBps"],
      properties: { subVendorMarginBps: { type: "integer", minimum: 0, maximum: 9_500, multipleOf: 500 } }
    });
    const previewProperties = schemas.KnowledgeSubVendorCalculationSettings!.properties as OpenApiObject;
    expect(previewProperties).not.toHaveProperty("subVendorMinimumMarginBps");
    for (const marginSchema of [properties.subVendorMarginBps, properties.subVendorMinimumMarginBps,
      previewProperties.subVendorMarginBps,
      (schemas.KnowledgeSubVendorCalculationPreview!.properties as OpenApiObject).subVendorMarginBps]) {
      expect(marginSchema).not.toHaveProperty("enum");
    }
    expect(properties.subVendorMarginBps!.description).toContain("including 10%, are valid without rewriting data");
    expect(schemas.KnowledgeSubVendorCalculationPreview!.description).toContain("signed balance");
    expect(schemas.KnowledgeSubVendorCalculationSettings!.description).toContain("adjusted cost / (1 - Lisno margin / 100)");
    expect(schemas.KnowledgeSubVendorCalculationPreview!.description).toContain("10000 / (10000 - subVendorMarginBps)");
    expect(schemas.KnowledgeSubVendorCalculationPreview!.properties).toMatchObject({
      subVendorMarginBps: { minimum: 0, maximum: 9_500, multipleOf: 500 },
      totalBeforeDiscountPaise: { description: expect.stringContaining("rounded half-up to integer paise") },
      subVendorMarginAmountPaise: { description: expect.stringContaining("selling price before discount minus revisedAmountPaise") }
    });
    expect(schemas.KnowledgePmcCalculationPreview!.description).toContain("10000 / (10000 - pmcMarginBps)");
    expect(schemas.KnowledgePmcCalculationSettings!.description).toContain("one selected Min. or Max. value");
    expect(schemas.KnowledgePmcCalculationPreview!.properties).toMatchObject({
      totalBeforeDiscountPaise: { description: expect.stringContaining("rounded half-up to integer paise") },
      pmcMarginAmountPaise: { description: expect.stringContaining("selling price before discount minus revisedAmountPaise") },
      finalVendorChargesPaise: { minimum: 0, description: expect.stringContaining("Adjusted cost preserved") }
    });
    expect(schemas.KnowledgePmcCalculationPreview!.description).toContain("discount applies only to the pre-discount PMC margin amount");
    expect((schemas.KnowledgePmcCalculationSettings!.properties as OpenApiObject)).not.toHaveProperty("pmcMinimumMarginBps");
    expect(properties.pmcMarginBps).not.toHaveProperty("enum");
  });

  it("documents the authoritative In-house true-margin and selling-price discount contract", () => {
    const schemas = componentSchemas();
    expect(schemas.KnowledgeInHouseModeCalculationSettings).toMatchObject({
      additionalProperties: false,
      required: ["baseRatePaise", "lowQuantityLimit", "minimumMarkupBps", "startingMarkupBps"],
      properties: {
        minimumMarkupBps: { minimum: 0, maximum: 9_999 },
        startingMarkupBps: { minimum: 0, maximum: 9_999 }
      },
      description: expect.stringContaining("divided by one minus the selected gross margin")
    });
    expect(schemas.KnowledgeModeCalculationPreview!.required).toEqual([
      "revisedUnitRatePaise", "revisedAmountPaise", "floorPricePaise", "maximumDiscountBps",
      "discountBasis", "totalPaise", "appliedImpactBps"
    ]);
    expect(schemas.KnowledgeModeCalculationPreview!.properties).toMatchObject({
      floorPricePaise: { description: expect.stringContaining("minimum gross margin") },
      maximumDiscountBps: { maximum: 10_000, description: expect.stringContaining("floor division") },
      discountBasis: { enum: ["selling_price"] },
      discount: {
        required: ["rateBps", "totalBeforeDiscountPaise", "amountPaise"],
        additionalProperties: false
      }
    });
    expect((schemas.KnowledgeModeCalculationPreview!.properties as OpenApiObject).discount)
      .not.toHaveProperty("properties.effectiveMarkupBps");
    expect((schemas.KnowledgePreviewRequest!.properties as OpenApiObject).modeCalculation)
      .toEqual({ $ref: "#/components/schemas/KnowledgeInHouseModeCalculationSettings" });
    const calculationMaps = schemas.KnowledgeModeCalculations!.oneOf as OpenApiObject[];
    const splitMap = calculationMaps[0]!.properties as OpenApiObject;
    const legacyMap = calculationMaps[1]!.properties as OpenApiObject;
    expect(splitMap.in_house_labor).toEqual({ allOf: [{ $ref: "#/components/schemas/KnowledgeInHouseModeCalculationSettings" }], nullable: true });
    expect(splitMap.in_house_material).toEqual({ allOf: [{ $ref: "#/components/schemas/KnowledgeInHouseModeCalculationSettings" }], nullable: true });
    expect(splitMap.in_house).toMatchObject({ allOf: [{ $ref: "#/components/schemas/KnowledgeInHouseModeCalculationSettings" }], nullable: true, deprecated: true });
    expect(legacyMap.in_house).toEqual({ allOf: [{ $ref: "#/components/schemas/KnowledgeInHouseModeCalculationSettings" }], nullable: true });
    expect(splitMap.pmc).toEqual({ allOf: [{ $ref: "#/components/schemas/KnowledgeModeCalculationSettings" }], nullable: true });
    expect(splitMap.sub_vendor).toEqual({ allOf: [{ $ref: "#/components/schemas/KnowledgeModeCalculationSettings" }], nullable: true });
    expect((schemas.KnowledgeConfigurationContext!.properties as OpenApiObject).formulaVersion)
      .toMatchObject({ enum: ["mode-margin-v2"], description: expect.stringContaining("In-house") });
  });

  it("documents scope lists only for canonical PMC and In-house configurations", () => {
    const schemas = componentSchemas();
    expect(schemas.KnowledgeModeScopeItem).toMatchObject({
      additionalProperties: false,
      required: ["id", "name", "selected"],
      properties: { selected: { type: "boolean" } }
    });
    const alternatives = schemas.KnowledgeModeConfiguration!.oneOf as OpenApiObject[];
    const pmc = alternatives.find((schema) =>
      ((schema.properties as OpenApiObject | undefined)?.modeKind as OpenApiObject | undefined)?.enum?.[0] === "pmc")!;
    const inHouse = alternatives.find((schema) =>
      ((schema.properties as OpenApiObject | undefined)?.executionSource as OpenApiObject | undefined)?.enum?.[0] === "in_house")!;
    const subVendor = alternatives.find((schema) =>
      ((schema.properties as OpenApiObject | undefined)?.executionSource as OpenApiObject | undefined)?.enum?.[0] === "sub_vendor")!;
    expect(pmc.properties).toMatchObject({ inclusions: { type: "array" }, exclusions: { type: "array" } });
    expect(inHouse.properties).toMatchObject({ inclusions: { type: "array" }, exclusions: { type: "array" } });
    expect(subVendor.properties).not.toHaveProperty("inclusions");
    expect(subVendor.properties).not.toHaveProperty("exclusions");
  });

  it("serves a public OpenAPI document with local API and JWT configuration", async () => {
    const response = await request(app).get("/openapi.json");

    expect(response.status).toBe(200);
    expect(response.type).toBe("application/json");
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.headers["x-robots-tag"]).toBe("noindex, nofollow");
    expect(response.body).toMatchObject({
      openapi: "3.0.3",
      info: { title: "Lisno API" },
      servers: [{ url: "/api/v1" }],
      components: {
        securitySchemes: {
          bearerAuth: {
            type: "http",
            scheme: "bearer",
            bearerFormat: "JWT"
          },
          workerBearerAuth: { type: "http", scheme: "bearer" },
          extractionClaimToken: {
            type: "apiKey",
            in: "header",
            name: "X-Extraction-Claim-Token"
          }
        }
      }
    });
    expect(response.body.paths["/auth/login"].post.security).toEqual([]);
    expect(response.body.paths["/projects"].get.security).toEqual([
      { bearerAuth: [] }
    ]);
  });

  it("serves Swagger HTML, local assets, and a locked-down initializer", async () => {
    const page = await request(app).get("/api-docs/");

    expect(page.status).toBe(200);
    expect(page.type).toBe("text/html");
    expect(page.text).toContain("<title>Lisno API documentation</title>");
    expect(page.text).toContain(
      '<meta name="robots" content="noindex, nofollow" />'
    );
    expect(page.text).toContain("./swagger-ui.css");
    expect(page.text).not.toMatch(/cdn\.|unpkg|jsdelivr/iu);
    expect(page.headers["content-security-policy"]).toContain(
      "script-src 'self'"
    );
    expect(page.headers["x-frame-options"]).toBe("DENY");

    const stylesheet = await request(app).get("/api-docs/swagger-ui.css");
    expect(stylesheet.status).toBe(200);
    expect(stylesheet.type).toMatch(/text\/css/iu);
    expect(stylesheet.headers["cache-control"]).toBe(
      "public, max-age=86400"
    );

    const initializer = await request(app).get(
      "/api-docs/swagger-ui-init.js"
    );
    expect(initializer.status).toBe(200);
    expect(initializer.type).toMatch(/javascript/iu);
    expect(initializer.text).toMatch(/"url":\s*"\/openapi\.json"/u);
    expect(initializer.text).toMatch(/"validatorUrl":\s*null/u);
    expect(initializer.text).toMatch(/"persistAuthorization":\s*false/u);
    expect(initializer.headers["cache-control"]).toBe("no-store");
  });

  it("documents generic direct spending without the receipt-backed Procurement class", () => {
    const requestSchema = componentSchemas().FinanceLedgerEntryRequest as {
      oneOf: Array<{
        properties: { expenseClass?: { enum?: unknown[] } };
      }>;
    };
    expect(requestSchema.oneOf[0]?.properties.expenseClass?.enum).toEqual([
      "employee_payment",
      "other"
    ]);

    const readSchema = componentSchemas().FinanceLedgerEntry as {
      properties: { expenseClass?: { enum?: unknown[] } };
    };
    expect(readSchema.properties.expenseClass?.enum).toContain("procurement");
  });

  it("documents bounded Super Admin dashboard reads and explicit units", () => {
    const overview = openApiDocument.paths["/admin/dashboard/overview"]?.get;
    const projects = openApiDocument.paths["/admin/dashboard/projects"]?.get;
    const workforce = openApiDocument.paths["/admin/dashboard/workforce"]?.get;
    for (const operation of [overview, projects, workforce]) {
      expect(operation?.security).toEqual([{ bearerAuth: [] }]);
      expect(operation?.["x-lisno-permission"]).toBe("admin.dashboard.read");
    }
    expect((projects?.parameters as Array<{ name: string; schema: Record<string, unknown> }>))
      .toEqual(expect.arrayContaining([
        expect.objectContaining({ name: "limit", schema: expect.objectContaining({ maximum: 50 }) }),
        expect.objectContaining({ name: "periodDays", schema: expect.objectContaining({ enum: [7, 30, 90, 365] }) })
      ]));
    expect(componentSchemas()).toHaveProperty("DashboardRatio");
    expect(componentSchemas()).toHaveProperty("DashboardDataQuality");
    expect(componentSchemas()).toHaveProperty("SuperAdminDashboardOverview");
    const schemas = componentSchemas() as Record<string, {
      additionalProperties?: boolean;
      properties?: Record<string, unknown>;
    }>;
    expect(schemas.SuperAdminDashboardOverview?.additionalProperties).toBe(false);
    expect(schemas.SuperAdminDashboardOverview?.properties?.projects).toEqual({
      $ref: "#/components/schemas/DashboardProjectsMetrics"
    });
    expect(schemas.SuperAdminDashboardOverview?.properties?.clients).toEqual({
      $ref: "#/components/schemas/DashboardClientMetrics"
    });
    expect(schemas.SuperAdminDashboardOverview?.properties?.comparison).toEqual({
      $ref: "#/components/schemas/DashboardComparison"
    });
    const clientMetrics = schemas.DashboardClientMetrics as {
      required?: string[];
      properties?: Record<string, { enum?: string[]; nullable?: boolean }>;
    };
    expect(clientMetrics.required).toEqual(expect.arrayContaining([
      "accountsStatus",
      "relationshipsStatus",
      "registeredAccounts",
      "clientsWithProjects",
      "invalidProjectClientLinks"
    ]));
    expect(clientMetrics.properties?.accountsStatus?.enum).toEqual(["available", "unavailable"]);
    expect(clientMetrics.properties?.registeredAccounts?.nullable).toBe(true);
    expect(clientMetrics.properties?.relationshipsUnavailableReason?.nullable).toBe(true);
    const comparison = schemas.DashboardComparison as {
      required?: string[];
      properties?: Record<string, {
        maxItems?: number;
        properties?: Record<string, unknown>;
        required?: string[];
      }>;
    };
    expect(comparison.required).toEqual(["window", "metrics", "currentBuckets", "previousBuckets"]);
    expect(comparison.properties?.metrics?.required).toEqual([
      "projects_created",
      "clients_created",
      "projects_completed",
      "execution_tasks_completed",
      "estimates_approved",
      "design_plans_approved",
      "recorded_expenses_paise"
    ]);
    expect(comparison.properties?.currentBuckets?.maxItems).toBe(90);
    expect(comparison.properties?.previousBuckets?.maxItems).toBe(90);
    const comparisonMetric = schemas.DashboardComparisonMetric as {
      properties?: Record<string, { enum?: string[]; nullable?: boolean }>;
    };
    expect(comparisonMetric.properties?.changeKind?.enum).toEqual([
      "percentage",
      "new",
      "no_change",
      "unavailable"
    ]);
    expect(comparisonMetric.properties?.changeBps?.nullable).toBe(true);
    expect(comparisonMetric.properties?.previousUnavailableReason?.nullable).toBe(true);
    expect(schemas.SuperAdminDashboardProjectPage?.properties?.items).toEqual({
      type: "array",
      items: { $ref: "#/components/schemas/DashboardProjectRow" }
    });
    expect(schemas.SuperAdminDashboardWorkforcePage?.properties?.items).toEqual({
      type: "array",
      items: { $ref: "#/components/schemas/DashboardWorkforceRow" }
    });
    expect(schemas.DashboardProjectRow?.additionalProperties).toBe(false);
    expect(schemas.DashboardWorkforceRow?.additionalProperties).toBe(false);
  });

  it("keeps the documentation surface read-only, narrow, and configurable", async () => {
    const methodRejected = await request(app).post("/api-docs/");
    expect(methodRejected.status).toBe(405);
    expect(methodRejected.headers.allow).toBe("GET, HEAD");
    expect(methodRejected.body.error.code).toBe("METHOD_NOT_ALLOWED");

    const hiddenVendorPage = await request(app).get(
      "/api-docs/oauth2-redirect.html"
    );
    expect(hiddenVendorPage.status).toBe(404);

    const disabled = createApp({
      auth: {
        jwtSecret: "disabled-api-docs-secret-with-enough-entropy",
        jwtExpiresInSeconds: 900
      },
      apiDocsEnabled: false
    });
    expect((await request(disabled).get("/api-docs/")).status).toBe(404);
    expect((await request(disabled).get("/openapi.json")).status).toBe(404);
  });

  it("documents every canonical human route with bearer security and path parameters", () => {
    for (const registered of HUMAN_JWT_OPERATION_LIST) {
      const { method, path } = splitHumanOperationKey(registered.key);
      const documented = openApiDocument.paths[openApiPathForRoute(path)]?.[
        method.toLowerCase()
      ];

      expect(documented, registered.key).toBeDefined();
      expect(documented?.security, registered.key).toEqual([
        { bearerAuth: [] }
      ]);
      expect(documented?.["x-lisno-permission"], registered.key).toBe(
        registered.permission
      );

      const expectedParameters = Array.from(
        path.matchAll(/:([A-Za-z][A-Za-z0-9_]*)/gu),
        (match) => match[1]
      );
      const documentedParameters = (
        (documented?.parameters ?? []) as Array<{
          name?: string;
          in?: string;
          required?: boolean;
        }>
      )
        .filter((parameter) => parameter.in === "path")
        .map((parameter) => parameter.name);
      expect(documentedParameters, registered.key).toEqual(
        expectedParameters
      );
    }
  });

  it("documents revision-bound Client design signoff separately from Designer signoff", () => {
    const path = openApiDocument.paths["/projects/{projectId}/design-plan/client-signoff"]!;
    expect(path.get).toBeDefined();
    expect(path.post).toBeDefined();
    expect(openApiDocument.components.schemas.ClientDesignSignoffCommand).toHaveProperty("additionalProperties", false);
    expect(openApiDocument.components.schemas.ClientDesignSignoffCommand).toHaveProperty("required", [
      "expectedReviewRoundId", "expectedDesignPlanVersion", "expectedDesignLifecycleVersion", "expectedSourceDigest", "confirmation", "idempotencyKey"
    ]);
    expect(openApiDocument.components.schemas.DesignSignoffView).toHaveProperty("properties.state.enum",
      expect.arrayContaining(["awaiting_client_signoff", "awaiting_designer_signoff"]));
  });

  it("contains all 645 routes without versioning paths twice", () => {
    const methods = new Set(["get", "post", "put", "patch", "delete"]);
    const operationCount = Object.values(openApiDocument.paths).reduce(
      (total, pathItem) =>
        total + Object.keys(pathItem).filter((method) => methods.has(method)).length,
      0
    );

    expect(operationCount).toBe(HUMAN_JWT_OPERATION_LIST.length + 21);
    expect(operationCount).toBe(645);
    expect(Object.keys(openApiDocument.paths).some((path) =>
      path.startsWith("/api/v1")
    )).toBe(false);
  });

  it("documents all AI Estimator Knowledge operations with exact schemas and 422", () => {
    const knowledgeOperations = HUMAN_JWT_OPERATION_LIST.filter(
      ({ availability, key }) => availability === "ai_estimator_knowledge" && !key.includes("/procurement/vendor-kpis") && !key.includes("/procurement/vendor-inductions") && !key.includes("basket-proposals")
    );
    expect(knowledgeOperations).toHaveLength(90);

    for (const registered of knowledgeOperations) {
      const { method, path } = splitHumanOperationKey(registered.key);
      const documented = openApiDocument.paths[openApiPathForRoute(path)]?.[
        method.toLowerCase()
      ];
      expect(documented?.tags, registered.key).toEqual([
        "AI Estimator Knowledge"
      ]);
      expect(documented?.responses?.["422"], registered.key).toEqual({
        $ref: "#/components/responses/UnprocessableKnowledge"
      });
      if (registered.key === "PUT /admin/ai-estimator-knowledge/vendors/:id/photo") {
        expect(documented?.requestBody).toMatchObject({
          required: true,
          "x-lisno-schema-completeness": "exact",
          content: { "multipart/form-data": { schema: { $ref: "#/components/schemas/KnowledgeVendorPhotoUpload" } } }
        });
      } else if (registered.key.endsWith("/msme-certificate-uploads")) {
        expect(documented?.requestBody, registered.key).toMatchObject({
          required: true,
          "x-lisno-schema-completeness": "exact",
          content: { "multipart/form-data": { schema: { $ref: expect.stringMatching(/^#\/components\/schemas\/KnowledgeVendorCertificate/u) } } }
        });
      } else if (registered.key === "PUT /admin/ai-estimator-knowledge/basket-request-notifications/:notificationId/read") {
        expect(documented?.requestBody).toMatchObject({
          required: false, "x-lisno-schema-completeness": "exact",
          content: { "application/json": { schema: { $ref: "#/components/schemas/KnowledgeVendorBasketRequestNotificationRead" } } }
        });
      } else if (method !== "GET") {
        expect(documented?.requestBody, registered.key).toMatchObject({
          required: true,
          "x-lisno-schema-completeness": "exact",
          content: {
            "application/json": {
              schema: { $ref: expect.stringMatching(/^#\/components\/schemas\/(?:Knowledge|ProcurementMaterialUpdateRequest)/u) }
            }
          }
        });
      }
      expect(documented?.requestBody, registered.key).not.toMatchObject({
        content: {
          "application/json": {
            schema: { $ref: "#/components/schemas/GenericJsonObject" }
          }
        }
      });
    }

    expect(
      openApiDocument.paths[
        "/admin/ai-estimator-knowledge/main-lines/{mainLineId}/revisions/{revisionId}/sections/{sectionKey}"
      ]?.put?.parameters
    ).toEqual(expect.arrayContaining([
      expect.objectContaining({
        name: "sectionKey",
        schema: { $ref: "#/components/schemas/KnowledgeSectionKey" }
      })
    ]));
    expect(
      openApiDocument.paths[
        "/admin/ai-estimator-knowledge/main-lines/{mainLineId}/revisions/{revisionId}/sections/{sectionKey}"
      ]?.get?.responses?.["2XX"]
    ).toMatchObject({
      content: {
        "application/json": {
          schema: {
            properties: {
              data: { $ref: "#/components/schemas/KnowledgeSectionEnvelope" }
            }
          }
        }
      }
    });
    expect(
      openApiDocument.paths[
        "/admin/ai-estimator-knowledge/main-lines/{mainLineId}/revisions/{revisionId}/sections/{sectionKey}"
      ]?.put?.responses?.["2XX"]
    ).toMatchObject({
      content: {
        "application/json": {
          schema: {
            properties: {
              data: { $ref: "#/components/schemas/KnowledgeSectionMutationEnvelope" }
            }
          }
        }
      }
    });
    expect(
      openApiDocument.paths[
        "/admin/ai-estimator-knowledge/main-lines/{mainLineId}/revisions/{revisionId}/sections/{sectionKey}"
      ]?.put?.responses?.["503"]
    ).toEqual({ $ref: "#/components/responses/ServiceUnavailable" });
    expect(componentSchemas().KnowledgeSectionMutationEnvelope).toMatchObject({
      additionalProperties: false,
      required: expect.arrayContaining(["version", "aggregateVersion"]),
      properties: {
        version: { type: "integer", minimum: 1 },
        aggregateVersion: { type: "integer", minimum: 1 }
      }
    });
    const sectionPayloads = componentSchemas().KnowledgeSectionPayload!.anyOf as OpenApiObject[];
    const recommendationPayload = sectionPayloads.find((schema) =>
      (schema.properties as Record<string, unknown>).budgetAlterations
    )!;
    const budgetAlterations = (recommendationPayload.properties as Record<string, OpenApiObject>).budgetAlterations!;
    const targetShapes = (budgetAlterations.items as OpenApiObject).oneOf as OpenApiObject[];
    expect(targetShapes).toHaveLength(2);
    expect(targetShapes[0]).toMatchObject({ additionalProperties: false,
      properties: { targetKind: { enum: ["main_line"] }, targetType: { enum: ["catalog", "temporary"] } } });
    expect(targetShapes[0]!.required).not.toContain("targetKind");
    expect(targetShapes[1]).toMatchObject({ additionalProperties: false,
      required: expect.arrayContaining(["targetKind", "targetType", "targetSubBasketId", "targetMainLineId"]),
      properties: { targetKind: { enum: ["sub_basket"] }, targetType: { enum: [null] }, targetMainLineId: { enum: [null] } } });
    expect(componentSchemas().KnowledgeItemListItem).toMatchObject({
      required: expect.arrayContaining(["completionRequired"]),
      properties: { completionRequired: { type: "boolean" } }
    });
    expect(componentSchemas().KnowledgeMainLine).toMatchObject({
      required: expect.arrayContaining(["completionRequired"]),
      properties: { completionRequired: { type: "boolean" } }
    });
    expect(componentSchemas().KnowledgeTemporaryMainLineReference)
      .toHaveProperty("properties.rules.items.properties.targetKind.enum", ["main_line", "sub_basket"]);
    expect(
      openApiDocument.paths[
        "/admin/ai-estimator-knowledge/baskets/{basketId}/sub-baskets/{subBasketId}"
      ]?.patch
    ).toMatchObject({
      summary: "Rename a Sub Basket with contextual lifecycle validation",
      "x-lisno-permission": "ai_estimator_knowledge.configuration.update",
      requestBody: {
        content: {
          "application/json": {
            schema: { $ref: "#/components/schemas/KnowledgeSubBasketUpdateRequest" }
          }
        }
      },
      responses: {
        "2XX": {
          content: {
            "application/json": {
              schema: { properties: { data: { $ref: "#/components/schemas/KnowledgeSubBasket" } } }
            }
          }
        }
      }
    });
    expect(componentSchemas().KnowledgeSubBasketUpdateRequest).toMatchObject({
      additionalProperties: false,
      required: ["expectedVersion", "name"],
      properties: { managementContext: { enum: ["configuration"] } }
    });
    expect(componentSchemas().KnowledgePermanentDeleteSubBasketRequest).toMatchObject({
      additionalProperties: false,
      required: ["expectedVersion", "confirmationName", "reason", "impactToken"],
      properties: { draftOnly: { type: "boolean", enum: [true] } }
    });
    expect(componentSchemas().KnowledgeSubBasketDeletionImpact).toMatchObject({
      required: ["basketId", "subBasketId", "subBasketName", "version", "mainLineCount", "referenceCount", "vendorReferenceCount", "impactToken"]
    });
    expect(openApiDocument.paths["/admin/ai-estimator-knowledge/baskets/{basketId}/sub-baskets/{subBasketId}/deletion-impact"]?.get).toMatchObject({
      "x-lisno-permission": "ai_estimator_knowledge.configuration.lifecycle"
    });
    expect(componentSchemas().KnowledgeDraftSubBasketGuard).toMatchObject({
      additionalProperties: false,
      required: ["subBasketId", "expectedVersion"]
    });
    expect(componentSchemas().KnowledgeMainLineUpdateRequest)
      .toHaveProperty("properties.draftSubBasketGuard.$ref", "#/components/schemas/KnowledgeDraftSubBasketGuard");
    expect(componentSchemas().KnowledgeMainLineDeleteRequest)
      .toHaveProperty("properties.draftSubBasketGuard.$ref", "#/components/schemas/KnowledgeDraftSubBasketGuard");
    expect(componentSchemas().KnowledgeDraftItemGuard).toMatchObject({
      additionalProperties: false,
      required: ["basketId", "subBasketId"],
      properties: { subBasketId: { nullable: true, enum: [null] } }
    });
    for (const name of ["KnowledgeMainLineUpdateRequest", "KnowledgeMainLineDeleteRequest"]) {
      expect(componentSchemas()[name]).toMatchObject({
        properties: { draftItemGuard: { $ref: "#/components/schemas/KnowledgeDraftItemGuard" } },
        not: { required: ["draftSubBasketGuard", "draftItemGuard"] }
      });
    }
    expect(componentSchemas().KnowledgeMainLineUpdateRequest).toHaveProperty("properties.estimationVisibility.enum", ["internal", "external"]);
    for (const name of ["KnowledgeMainLine", "KnowledgeItemListItem", "KnowledgeItemDetail"]) {
      expect(componentSchemas()[name]).toHaveProperty("properties.estimationVisibility.default", "internal");
    }
    expect(componentSchemas().EstimateRequirementCreate).toHaveProperty("properties.mainLineId.nullable", true);
    expect(componentSchemas().EstimateRequirementUpdate).toHaveProperty("properties.mainLineId.nullable", true);
    expect(componentSchemas().EstimateRequirements).toHaveProperty("properties.mainLines.items.required", ["id", "mainBasketId", "subBasketId", "subBasketName", "name"]);
    expect(componentSchemas().KnowledgeMainLineUpdateRequest).toHaveProperty("anyOf", [
      { required: ["name"] }, { required: ["description"] }, { required: ["displayOrder"] }, { required: ["estimationVisibility"] }
    ]);

    const previewRequest = componentSchemas().KnowledgePreviewRequest as {
      additionalProperties?: boolean;
      properties: Record<string, unknown>;
    };
    const contextRequest = componentSchemas().KnowledgeContextRequest as {
      additionalProperties?: boolean;
      required?: string[];
      properties: Record<string, unknown>;
      allOf?: unknown[];
    };
    const previewResponse = componentSchemas().KnowledgePreview as {
      properties: Record<string, unknown>;
    };
    expect(previewRequest.additionalProperties).toBe(false);
    expect(previewRequest.properties).not.toHaveProperty("finalPrice");
    expect(previewRequest.properties.pmcCalculation).toMatchObject({ $ref: "#/components/schemas/KnowledgePmcCalculationSettings" });
    expect(previewResponse.properties.pmcCalculation).toEqual({ $ref: "#/components/schemas/KnowledgePmcCalculationPreview" });
    expect(componentSchemas().KnowledgePmcCalculationSettings).toMatchObject({
      additionalProperties: false,
      required: ["baseRatePaise", "lowQuantityLimit", "pmcMarginBps"],
      properties: { pmcMarginBps: { type: "integer", minimum: 1_000, maximum: 2_000 },
        impactBps: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER - 10_000 } }
    });
    expect(componentSchemas().KnowledgePmcCalculationPreview).toMatchObject({
      required: expect.arrayContaining(["baseAmountPaise", "lowQuantityImpactAmountPaise", "pmcMarginBps", "pmcMarginAmountPaise", "totalBeforeDiscountPaise", "totalPaise", "finalVendorChargesPaise"]),
      properties: { pmcMarginAmountPaise: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
        finalVendorChargesPaise: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
        totalPaise: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
        discount: { properties: { rateBps: { type: "integer", minimum: 0, maximum: 10_000 } } } }
    });
    expect(componentSchemas().KnowledgePmcCalculationPreview).not.toHaveProperty("properties.effectiveMarginBps");
    expect(componentSchemas().KnowledgePmcCalculationPreview).not.toHaveProperty("properties.discount.properties.effectiveMarginBps");
    expect(componentSchemas().KnowledgePmcCalculationPreview).not.toHaveProperty("properties.additionalLowQuantityImpactBps");
    expect(componentSchemas().KnowledgePmcCalculationPreview).not.toHaveProperty("properties.additionalLowQuantityImpactAmountPaise");
    expect(previewRequest.properties.subVendorCalculation).toMatchObject({ $ref: "#/components/schemas/KnowledgeSubVendorCalculationSettings" });
    expect(previewResponse.properties.subVendorCalculation).toEqual({ $ref: "#/components/schemas/KnowledgeSubVendorCalculationPreview" });
    expect(componentSchemas().KnowledgeSubVendorCalculationSettings).toMatchObject({
      additionalProperties: false,
      required: ["baseRatePaise", "lowQuantityLimit", "subVendorMarginBps"],
      properties: { subVendorMarginBps: { type: "integer", minimum: 0, maximum: 9_500, multipleOf: 500 } }
    });
    expect(componentSchemas().KnowledgeSubVendorCalculationSettings).not.toHaveProperty("properties.pmcMarginBps");
    expect(componentSchemas().KnowledgeSubVendorCalculationPreview).toMatchObject({
      additionalProperties: false,
      required: expect.arrayContaining(["baseAmountPaise", "lowQuantityImpactAmountPaise", "subVendorMarginBps", "subVendorMarginAmountPaise", "totalBeforeDiscountPaise", "totalPaise", "finalVendorChargesPaise"]),
      properties: { subVendorMarginAmountPaise: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
        finalVendorChargesPaise: { type: "integer", minimum: -Number.MAX_SAFE_INTEGER, maximum: Number.MAX_SAFE_INTEGER },
        totalPaise: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
        discount: { properties: { rateBps: { type: "integer", minimum: 0, maximum: 10_000 } } } }
    });
    expect(componentSchemas().KnowledgeSubVendorCalculationPreview).not.toHaveProperty("properties.pmcMarginAmountPaise");
    expect(contextRequest.additionalProperties).toBe(false);
    expect(contextRequest.required).toEqual(["mainBasketId", "mainLineId"]);
    expect(contextRequest.properties).not.toHaveProperty("name");
    expect(contextRequest.properties.modeKind).toMatchObject({
      type: "string",
      enum: ["pmc", "execution"]
    });
    expect(contextRequest.properties.executionSource).toMatchObject({
      type: "string",
      enum: ["sub_vendor", "in_house"]
    });
    expect(contextRequest.allOf).toEqual([
      { not: { required: ["modeId", "modeKind"] } },
      {
        anyOf: [
          { not: { required: ["executionSource"] } },
          {
            required: ["modeKind"],
            properties: { modeKind: { enum: ["execution"] } }
          }
        ]
      }
    ]);
    expect(previewRequest.properties).not.toHaveProperty("modeKind");
    expect(previewResponse.properties).not.toHaveProperty("finalPrice");

    const sectionPayload = componentSchemas().KnowledgeSectionPayload as {
      anyOf: Array<{
        description?: string;
        additionalProperties?: boolean;
        properties?: Record<string, unknown>;
      }>;
    };
    const advancedPayload = sectionPayload.anyOf.find((schema) =>
      schema.description?.startsWith("advanced section payload"));
    expect(advancedPayload).toMatchObject({
      additionalProperties: false,
      properties: {
        modeConfigurations: {
          type: "array",
          items: { $ref: "#/components/schemas/KnowledgeModeConfiguration" }
        }
      }
    });
    expect(componentSchemas().KnowledgeModeConfiguration).toMatchObject({
      oneOf: [
        {
          type: "object",
          additionalProperties: false,
          required: ["id", "modeKind", "fields"],
          properties: {
            modeKind: { enum: ["pmc"] },
            fields: {
              type: "array",
              maxItems: 50,
              items: { $ref: "#/components/schemas/KnowledgeModeFieldInput" }
            }
          }
        },
        {
          type: "object",
          additionalProperties: false,
          required: ["id", "modeKind", "executionSource", "fields"],
          properties: {
            modeKind: { enum: ["execution"] },
            executionSource: { enum: ["sub_vendor"] },
            fields: {
              type: "array",
              maxItems: 50,
              items: { $ref: "#/components/schemas/KnowledgeModeFieldInput" }
            }
          }
        },
        {
          type: "object",
          additionalProperties: false,
          required: ["id", "modeKind", "executionSource", "fields"],
          properties: {
            modeKind: { enum: ["execution"] },
            executionSource: { enum: ["in_house"] },
            fields: {
              type: "array",
              maxItems: 50,
              items: { $ref: "#/components/schemas/KnowledgeModeFieldInput" }
            },
            inclusions: { type: "array", items: { $ref: "#/components/schemas/KnowledgeModeScopeItem" } },
            exclusions: { type: "array", items: { $ref: "#/components/schemas/KnowledgeModeScopeItem" } }
          }
        },
        {
          type: "object",
          additionalProperties: false,
          deprecated: true,
          required: ["id", "modeKind", "fields"],
          properties: {
            modeKind: { enum: ["execution"] },
            fields: {
              type: "array",
              maxItems: 50,
              items: { $ref: "#/components/schemas/KnowledgeModeFieldInput" }
            }
          }
        },
        {
          type: "object",
          additionalProperties: false,
          required: ["id", "modeId", "fields"],
          properties: {
            modeId: { deprecated: true },
            fields: {
              type: "array",
              maxItems: 50,
              items: { $ref: "#/components/schemas/KnowledgeModeFieldInput" }
            }
          }
        }
      ]
    });
    expect(componentSchemas().KnowledgeModeField).toMatchObject({
      oneOf: [
        { $ref: "#/components/schemas/KnowledgeModeNonChoiceField" },
        { $ref: "#/components/schemas/KnowledgeModeChoiceField" }
      ]
    });
    expect(componentSchemas().KnowledgeModeNonChoiceField).toMatchObject({
      type: "object",
      additionalProperties: false,
      required: ["id", "type", "label", "options"],
      properties: {
        type: {
          enum: ["text", "textarea", "number", "checkbox"]
        },
        options: { type: "array", maxItems: 0 }
      }
    });
    expect(componentSchemas().KnowledgeModeChoiceField).toMatchObject({
      type: "object",
      additionalProperties: false,
      required: ["id", "type", "label", "options"],
      properties: {
        type: { enum: ["radio", "dropdown"] },
        options: {
          type: "array",
          minItems: 1,
          maxItems: 50,
          uniqueItems: true,
          items: {
            type: "string",
            minLength: 1,
            maxLength: 240,
            pattern: "^\\S(?:[\\s\\S]*\\S)?$"
          }
        }
      }
    });
    expect(componentSchemas().KnowledgeModeNonChoiceField).not.toHaveProperty("properties.value");
    expect(componentSchemas().KnowledgeModeChoiceField).not.toHaveProperty("properties.value");
    expect(componentSchemas().KnowledgeValuedModeField).toMatchObject({
      oneOf: [
        { $ref: "#/components/schemas/KnowledgeValuedNonChoiceModeField" },
        { $ref: "#/components/schemas/KnowledgeValuedChoiceModeField" }
      ]
    });
    expect(componentSchemas().KnowledgeValuedNonChoiceModeField).toMatchObject({
      type: "object",
      additionalProperties: false,
      required: ["id", "type", "label", "options", "value"],
      properties: {
        value: {
          oneOf: [
            { type: "string", maxLength: 4_000, nullable: true },
            { type: "boolean" }
          ]
        }
      }
    });
    expect(componentSchemas().KnowledgeValuedNonChoiceModeField).toMatchObject({
      properties: {
        type: { enum: ["text", "textarea", "number", "checkbox"] },
        options: { type: "array", maxItems: 0 }
      }
    });
    expect(componentSchemas().KnowledgeValuedChoiceModeField).toMatchObject({
      properties: {
        type: { enum: ["radio", "dropdown"] },
        options: {
          type: "array",
          minItems: 1,
          maxItems: 50,
          uniqueItems: true,
          items: { pattern: "^\\S(?:[\\s\\S]*\\S)?$" }
        },
        value: {
          oneOf: [
            { type: "string", maxLength: 4_000, nullable: true },
            { type: "boolean" }
          ]
        }
      }
    });

    const pricingPayload = sectionPayload.anyOf.find((schema) =>
      schema.description?.startsWith("pricing section payload"));
    expect(pricingPayload).toMatchObject({
      additionalProperties: false,
      properties: {
        specifications: {
          type: "array",
          maxItems: 50,
          items: { $ref: "#/components/schemas/KnowledgeSpecification" }
        },
        brands: {
          type: "array",
          items: { $ref: "#/components/schemas/KnowledgeBrand" },
          description: expect.stringContaining("separate from reusable procurement Vendor masters")
        },
        priceEntries: {
          type: "array",
          items: { $ref: "#/components/schemas/KnowledgePriceEntryCommand" },
          description: expect.stringContaining("null Specification scope")
        }
      }
    });
    expect(componentSchemas().KnowledgeSpecification).toEqual({
      description: expect.stringContaining("brandId and brandIds are mutually exclusive"),
      oneOf: [
        { $ref: "#/components/schemas/KnowledgeDescriptiveSpecification" },
        { $ref: "#/components/schemas/KnowledgeCanonicalSpecification" }
      ]
    });
    expect(componentSchemas().KnowledgeDescriptiveSpecification).toMatchObject({
      type: "object",
      additionalProperties: false,
      required: ["id", "name"],
      not: { required: ["brandId", "brandIds"] },
      properties: expect.objectContaining({
        brandIds: expect.objectContaining({
          type: "array", minItems: 0, maxItems: 200, uniqueItems: true,
          items: expect.objectContaining({ type: "string", maxLength: 240 }),
          description: expect.stringContaining("Each ID must resolve exactly once")
        }),
        brandId: expect.objectContaining({
          type: "string",
          maxLength: 240,
          pattern: "^(?:\\S(?:.*\\S)?)$",
          description: expect.stringContaining("not a reusable Vendor master ID")
        })
      }),
      example: {
        id: "specification-plywood",
        name: "Plywood",
        brandId: "brand-century-green",
        description: "18 mm BWP-grade plywood for the cabinet carcass."
      }
    });
    expect(componentSchemas().KnowledgeLegacySpecification).toMatchObject({
      deprecated: true,
      allOf: [{ $ref: "#/components/schemas/KnowledgeDescriptiveSpecification" }]
    });
    expect(componentSchemas().KnowledgeCanonicalSpecification).toMatchObject({
      deprecated: true,
      description: expect.stringContaining("Compatibility-only"),
      not: { required: ["brandId", "brandIds"] },
      "x-lisno-field-types": ["text", "textarea", "number", "radio", "dropdown", "checkbox"],
      example: {
        id: "specification-finish",
        name: "Finish",
        brandId: "brand-century-green",
        description: "Choose the approved finish.",
        type: "dropdown",
        options: ["Matte", "Gloss"],
        value: "Matte"
      },
      oneOf: expect.arrayContaining([
        expect.objectContaining({
          required: ["id", "name", "type", "options", "value"],
          properties: expect.objectContaining({
            type: { type: "string", enum: ["number"] },
            brandId: expect.objectContaining({ type: "string" }),
            brandIds: expect.objectContaining({ type: "array", maxItems: 200, uniqueItems: true }),
            value: expect.objectContaining({
              pattern: "^(0|[1-9][0-9]*)(\\.[0-9]{1,6})?$"
            })
          })
        }),
        expect.objectContaining({
          properties: expect.objectContaining({
            type: { type: "string", enum: ["checkbox"] },
            value: { type: "boolean" }
          })
        }),
        expect.objectContaining({
          properties: expect.objectContaining({
            type: { type: "string", enum: ["dropdown"] },
            options: expect.objectContaining({
              minItems: 1,
              maxItems: 50,
              uniqueItems: true,
              description: expect.stringContaining("normalized, case-insensitive")
            }),
            value: expect.objectContaining({
              description: "Null or one of the configured options."
            })
          })
        })
      ])
    });
    expect(componentSchemas().KnowledgeBrand).toMatchObject({
      type: "object",
      additionalProperties: false,
      required: ["id", "name"],
      properties: {
        id: expect.objectContaining({
          type: "string",
          maxLength: 240,
          pattern: "^(?:\\S(?:.*\\S)?)$"
        })
      },
      description: expect.stringContaining("distinct from reusable procurement Vendor masters")
    });
    expect(componentSchemas().KnowledgeSpecificationContext).toMatchObject({
      type: "object",
      additionalProperties: false,
      required: ["id", "name"],
      properties: {
        brandId: expect.objectContaining({ type: "string" }),
        brand: { $ref: "#/components/schemas/KnowledgeSpecificationBrandIdentity" },
        brandIds: expect.objectContaining({ type: "array", minItems: 2, maxItems: 200, uniqueItems: true }),
        brands: { type: "array", minItems: 2, maxItems: 200, items: { $ref: "#/components/schemas/KnowledgeSpecificationBrandIdentity" } }
      },
      oneOf: expect.any(Array),
      example: {
        brandIds: ["brand-century-green", "brand-greenply"],
        brands: [{ id: "brand-century-green", name: "Century Green" }, { id: "brand-greenply", name: "Greenply" }]
      }
    });
    expect(componentSchemas().KnowledgeSpecificationBrandIdentity).toMatchObject({
      properties: {
        id: {
          type: "string",
          minLength: 1,
          maxLength: 240,
          pattern: "^(?:\\S(?:.*\\S)?)$"
        }
      }
    });
    expect(componentSchemas().KnowledgeContext).toMatchObject({
      properties: {
        sections: {
          properties: {
            pricing: { $ref: "#/components/schemas/KnowledgePricingContext" }
          }
        }
      }
    });
    expect(componentSchemas().KnowledgeBudgetSetCommand).toMatchObject({
      type: "object",
      additionalProperties: false,
      required: [
        "operation", "vendorId", "uomId", "inputAmountPaise",
        "effectiveFrom", "effectiveTo"
      ],
      description: expect.stringContaining("business-only Budgeting command"),
      properties: {
        operation: { type: "string", enum: ["set_budget"] },
        sourcePriceVersionId: expect.objectContaining({ nullable: true }),
        inputAmountPaise: expect.objectContaining({
          type: "integer",
          minimum: 0,
          description: expect.stringContaining("derived by the server")
        })
      }
    });
    expect(componentSchemas().KnowledgeBudgetSetCommand.required).not.toContain("sourcePriceVersionId");
    expect(componentSchemas().KnowledgeBudgetSetCommand.properties).not.toHaveProperty("taxRuleId");
    expect(componentSchemas().KnowledgePriceEntryAppendCommand).toMatchObject({
      type: "object",
      additionalProperties: false,
      deprecated: true,
      description: expect.stringContaining("Compatibility-only"),
      required: expect.arrayContaining(["operation", "specificationId", "inputAmountPaise"]),
      properties: {
        operation: { type: "string", enum: ["append"] },
        specificationId: {
          type: "string",
          nullable: true,
          enum: [null],
          description: expect.stringContaining("not a price dimension")
        },
        inputAmountPaise: expect.objectContaining({
          type: "integer",
          minimum: 0,
          description: expect.stringContaining("integer paise")
        })
      }
    });
    expect(componentSchemas().KnowledgePriceEntryReferenceCommand).toMatchObject({
      type: "object",
      additionalProperties: false,
      required: ["operation", "priceEntryId", "priceVersionId"],
      properties: {
        operation: { type: "string", enum: ["reference"] },
        priceVersionId: expect.objectContaining({
          description: expect.stringContaining("historical versions may retain")
        })
      }
    });
    expect(componentSchemas().KnowledgePriceEntryCommand).toEqual({
      oneOf: [
        { $ref: "#/components/schemas/KnowledgeBudgetSetCommand" },
        { $ref: "#/components/schemas/KnowledgePriceEntryAppendCommand" },
        { $ref: "#/components/schemas/KnowledgePriceEntryReferenceCommand" }
      ]
    });
    expect(componentSchemas().KnowledgeSlabRate).toMatchObject({
      type: "object",
      additionalProperties: false,
      required: ["id", "specificationId", "uomId", "quantity", "unitRatePaise"],
      description: expect.stringContaining("neither accepted nor stored"),
      properties: {
        specificationId: expect.any(Object),
        uomId: expect.any(Object),
        quantity: expect.objectContaining({
          description: expect.stringContaining("UOM decimalScale")
        }),
        unitRatePaise: expect.objectContaining({
          type: "integer",
          minimum: 0,
          maximum: Number.MAX_SAFE_INTEGER
        })
      }
    });
    expect(componentSchemas().KnowledgeQuantitySlab).toMatchObject({
      type: "object",
      additionalProperties: false,
      required: ["id", "minimumQuantity", "maximumQuantity", "adjustmentBps"]
    });
    expect(componentSchemas().KnowledgeContextRequest).toMatchObject({
      properties: {
        specificationId: expect.objectContaining({
          description: expect.stringContaining("never changes price resolution")
        })
      }
    });
    expect(componentSchemas().KnowledgeSectionReferenceState).toEqual({
      type: "object",
      additionalProperties: false,
      required: ["specificationIds"],
      properties: {
        specificationIds: {
          type: "array",
          uniqueItems: true,
          description: expect.stringMatching(/priced quantity slabs.*Response-only removal guidance/u),
          items: expect.any(Object)
        }
      }
    });
    expect(componentSchemas().KnowledgeSectionEnvelope).toMatchObject({
      properties: {
        referenceState: { $ref: "#/components/schemas/KnowledgeSectionReferenceState" }
      }
    });
    expect(componentSchemas().KnowledgeSectionMutationEnvelope).toMatchObject({
      properties: {
        referenceState: { $ref: "#/components/schemas/KnowledgeSectionReferenceState" }
      }
    });

    expect(componentSchemas().KnowledgePriority).toMatchObject({
      type: "object",
      additionalProperties: false,
      required: expect.not.arrayContaining(["semanticTier", "dependencyEpoch"]),
      properties: {
        masterType: { type: "string", enum: ["priorities"] },
        semanticTier: {
          type: "string",
          enum: ["non_negotiable", "high", "medium", "low"],
          readOnly: true
        }
      }
    });
    expect(componentSchemas().KnowledgePriority.properties).not.toHaveProperty("dependencyEpoch");
    expect(componentSchemas().KnowledgePriority.properties).not.toHaveProperty("decimalScale");
    expect(componentSchemas().KnowledgePriorityPage).toMatchObject({
      properties: {
        items: {
          type: "array",
          items: { $ref: "#/components/schemas/KnowledgePriority" }
        }
      }
    });

    expect(componentSchemas().KnowledgeSurface).toMatchObject({
      type: "object",
      additionalProperties: false,
      required: expect.arrayContaining(["id", "code", "name"]),
      properties: {
        masterType: { type: "string", enum: ["surfaces"] }
      }
    });
    expect(componentSchemas().KnowledgeSurface.properties).not.toHaveProperty("typicalUomIds");
    expect(componentSchemas().KnowledgeSurface.properties).not.toHaveProperty("dependencyEpoch");
    expect(componentSchemas().KnowledgeSurface.properties).not.toHaveProperty("decimalScale");
    expect(componentSchemas().KnowledgeSurfacePage).toMatchObject({
      properties: {
        items: {
          type: "array",
          items: { $ref: "#/components/schemas/KnowledgeSurface" }
        }
      }
    });
    expect(componentSchemas().KnowledgeSurfaceCreateRequest).toMatchObject({
      type: "object",
      additionalProperties: false,
      required: ["name"],
      properties: {
        code: expect.any(Object)
      }
    });
    expect(componentSchemas().KnowledgeSurfaceCreateRequest.properties).not.toHaveProperty("typicalUomIds");
    expect(componentSchemas().KnowledgeSurfaceUpdateRequest).toMatchObject({
      type: "object",
      additionalProperties: false,
      required: ["expectedVersion"]
    });
    expect(componentSchemas().KnowledgeSurfaceUpdateRequest.properties).not.toHaveProperty("typicalUomIds");

    for (const method of ["get", "post", "patch", "delete"] as const) {
      expect(
        openApiDocument.paths[
          method === "get" || method === "post"
            ? "/admin/ai-estimator-knowledge/surfaces"
            : "/admin/ai-estimator-knowledge/surfaces/{id}"
        ]?.[method]?.responses?.["2XX"]
      ).toMatchObject({
        content: {
          "application/json": {
            schema: {
              properties: {
                data: method === "get"
                  ? { $ref: "#/components/schemas/KnowledgeSurfacePage" }
                  : { $ref: "#/components/schemas/KnowledgeSurface" }
              }
            }
          }
        }
      });
    }

    expect(
      openApiDocument.paths["/admin/ai-estimator-knowledge/surfaces"]?.post
        ?.requestBody
    ).toMatchObject({
      content: {
        "application/json": {
          schema: { $ref: "#/components/schemas/KnowledgeSurfaceCreateRequest" }
        }
      }
    });
    expect(
      openApiDocument.paths["/admin/ai-estimator-knowledge/surfaces/{id}"]?.patch
        ?.requestBody
    ).toMatchObject({
      content: {
        "application/json": {
          schema: { $ref: "#/components/schemas/KnowledgeSurfaceUpdateRequest" }
        }
      }
    });

    for (const schemaName of ["KnowledgeMasterCreateRequest", "KnowledgeMasterUpdateRequest"] as const) {
      const writeSchema = componentSchemas()[schemaName] as {
        properties: Record<string, unknown>;
      };
      expect(writeSchema.properties, schemaName).not.toHaveProperty("semanticTier");
      expect(writeSchema.properties, schemaName).not.toHaveProperty("dependencyEpoch");
    }

    expect(
      openApiDocument.paths["/admin/ai-estimator-knowledge/priorities"]?.get
        ?.responses?.["2XX"]
    ).toMatchObject({
      content: {
        "application/json": {
          schema: {
            properties: {
              data: { $ref: "#/components/schemas/KnowledgePriorityPage" }
            }
          }
        }
      }
    });
    expect(
      openApiDocument.paths["/admin/ai-estimator-knowledge/priorities"]?.post
        ?.responses?.["2XX"]
    ).toMatchObject({
      content: {
        "application/json": {
          schema: {
            properties: {
              data: { $ref: "#/components/schemas/KnowledgePriority" }
            }
          }
        }
      }
    });

    const createRequestNames = [
      "KnowledgeBasketCreateRequest",
      "KnowledgeMainLineCreateRequest",
      "KnowledgeMasterCreateRequest",
      "KnowledgeUomCreateRequest",
      "KnowledgeSurfaceCreateRequest",
      "KnowledgeTaxCreateRequest"
    ] as const;
    const basketResponse = componentSchemas().KnowledgeBasket as {
      required?: string[];
      properties: Record<string, { maximum?: number }>;
    };
    for (const schemaName of createRequestNames) {
      const createRequest = componentSchemas()[schemaName] as {
        required?: string[];
        properties: Record<string, { default?: unknown; deprecated?: boolean; maximum?: number }>;
      };
      expect(createRequest.required, schemaName).not.toContain("displayOrder");
      expect(createRequest.properties.displayOrder, schemaName).toMatchObject({
        deprecated: true,
        maximum: Number.MAX_SAFE_INTEGER
      });
      expect(createRequest.properties.displayOrder, schemaName).not.toHaveProperty("default");
    }
    expect(basketResponse.required).toContain("displayOrder");
    expect(basketResponse.properties.displayOrder).toMatchObject({
      maximum: Number.MAX_SAFE_INTEGER
    });

    const qualitySave = componentSchemas().KnowledgeBasketQualityUpdateRequest as {
      properties: Record<string, { description?: string }>;
    };
    const qualityParameter = componentSchemas().KnowledgeQualityParameter as {
      properties: Record<string, { description?: string; enum?: unknown[] }>;
    };
    expect(qualitySave.properties.parameters.description).toContain("fixed_count/1/project");
    expect(qualityParameter.properties.severity.enum).toEqual(["critical", "major", "minor", null]);
    expect(qualityParameter.properties.responsibleRole.description).toContain("site, pm, procurement, or vendor");
    expect(qualityParameter.properties.sampling.description).toContain("all/unit, all/room, all/zone, all/batch");
    expect(qualityParameter.properties.minimum.description).toContain("inclusive");

    const optionCreate = componentSchemas().KnowledgeQualityControlOptionCreateRequest as {
      additionalProperties?: boolean;
      description?: string;
      required?: string[];
      properties: Record<string, { enum?: string[]; maxLength?: number }>;
    };
    const option = componentSchemas().KnowledgeQualityControlOption as {
      additionalProperties?: boolean;
      required?: string[];
      properties: Record<string, { pattern?: string; enum?: string[] }>;
    };
    const optionList = componentSchemas().KnowledgeQualityControlOptionList as {
      additionalProperties?: boolean;
      required?: string[];
    };
    expect(optionCreate).toMatchObject({
      additionalProperties: false,
      required: ["kind", "name"],
      properties: {
        kind: { enum: ["frequency", "performer"] },
        name: { maxLength: 80 }
      }
    });
    expect(optionCreate.description).toContain("409 QUALITY_CONTROL_OPTION_EXISTS");
    expect(option).toMatchObject({
      additionalProperties: false,
      required: [
        "id", "kind", "name", "version", "createdById", "updatedById",
        "createdAt", "updatedAt"
      ],
      properties: {
        id: { pattern: "^qco_[0-9a-f]{24}$" },
        kind: { enum: ["frequency", "performer"] }
      }
    });
    expect(optionList).toMatchObject({
      additionalProperties: false,
      required: ["items"]
    });
    expect(openApiDocument.paths["/admin/ai-estimator-knowledge/quality-control-options"]?.get?.parameters)
      .toContainEqual(expect.objectContaining({
        name: "kind",
        in: "query",
        required: true,
        schema: { type: "string", enum: ["frequency", "performer"] }
      }));
    const itemNames = openApiDocument.paths["/admin/ai-estimator-knowledge/specification-item-names"]?.get;
    expect(itemNames).toMatchObject({ "x-lisno-permission": "ai_estimator_knowledge.configuration.read" });
    expect(itemNames?.parameters).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: "search", schema: { type: "string", maxLength: 240 } }),
      expect.objectContaining({ name: "checkName", schema: { type: "string", minLength: 1, maxLength: 240 } }),
      expect.objectContaining({ name: "limit", schema: { type: "integer", minimum: 1, maximum: 100, default: 20 } }),
      expect.objectContaining({ name: "offset", schema: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER, default: 0 } })
    ]));
    expect(componentSchemas().KnowledgeSpecificationItemNameList).toMatchObject({
      additionalProperties: false,
      required: ["items", "pagination", "exactMatch", "similarItems"],
      properties: { items: { maxItems: 100 }, similarItems: { maxItems: 5 }, exactMatch: { nullable: true } }
    });
    expect(openApiDocument.paths["/admin/ai-estimator-knowledge/quality-control-options"]?.post)
      .toMatchObject({
        "x-lisno-permission": "ai_estimator_knowledge.quality_control_options.create",
        requestBody: {
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/KnowledgeQualityControlOptionCreateRequest" }
            }
          }
        }
      });

    const permanentDeleteRequest = componentSchemas()
      .KnowledgePermanentDeleteBasketRequest as {
        additionalProperties?: boolean;
        required?: string[];
        properties?: Record<string, unknown>;
      };
    expect(permanentDeleteRequest).toMatchObject({
      additionalProperties: false,
      required: ["expectedVersion", "confirmationName", "reason"],
      properties: {
        expectedVersion: { type: "integer", minimum: 1 },
        confirmationName: { type: "string", minLength: 1, maxLength: 240 },
        reason: { type: "string", minLength: 1, maxLength: 1_000 }
      }
    });

    const impact = componentSchemas().KnowledgeBasketDeletionImpact as {
      additionalProperties?: boolean;
      required?: string[];
      properties?: Record<string, unknown>;
    };
    /* Vendor references block deletion; historical estimate references are reported. */
    expect(impact).toMatchObject({
      additionalProperties: false,
      required: [
        "basketId",
        "basketName",
        "version",
        "mainLineCount",
        "subBasketCount",
        "historicalReferenceCount",
        "vendorReferenceCount",
        "bootstrapOwned"
      ],
      properties: {
        mainLineCount: { type: "integer", minimum: 0 },
        subBasketCount: { type: "integer", minimum: 0 },
        historicalReferenceCount: { type: "integer", minimum: 0 },
        vendorReferenceCount: { type: "integer", minimum: 0 }
      }
    });
    expect(componentSchemas().KnowledgeBasketDeletionBlocker).toBeUndefined();
    expect(componentSchemas().KnowledgeMainLineDeletionResult).toMatchObject({
      additionalProperties: false,
      required: ["mainLineId", "deleted", "deletedAt"]
    });
    expect(componentSchemas().KnowledgePermanentDeleteBasketResult).toMatchObject({
      additionalProperties: false,
      required: ["basketId", "deleted", "deletedAt"],
      properties: {
        deleted: { type: "boolean", enum: [true] },
        deletedAt: { type: "string", format: "date-time" }
      }
    });

    expect(
      openApiDocument.paths[
        "/admin/ai-estimator-knowledge/baskets/{basketId}/deletion-impact"
      ]?.get?.["x-lisno-permission"]
    ).toBe("ai_estimator_knowledge.configuration.lifecycle");
    expect(
      openApiDocument.paths[
        "/admin/ai-estimator-knowledge/baskets/{basketId}/deletion-impact"
      ]?.get?.responses?.["2XX"]
    ).toMatchObject({
      content: {
        "application/json": {
          schema: {
            properties: {
              data: { $ref: "#/components/schemas/KnowledgeBasketDeletionImpact" }
            }
          }
        }
      }
    });
    expect(
      openApiDocument.paths[
        "/admin/ai-estimator-knowledge/baskets/{basketId}"
      ]?.delete?.requestBody
    ).toMatchObject({
      required: true,
      "x-lisno-schema-completeness": "exact",
      content: {
        "application/json": {
          schema: {
            $ref: "#/components/schemas/KnowledgePermanentDeleteBasketRequest"
          }
        }
      }
    });
    expect(
      openApiDocument.paths[
        "/admin/ai-estimator-knowledge/baskets/{basketId}"
      ]?.delete?.responses?.["2XX"]
    ).toMatchObject({
      content: {
        "application/json": {
          schema: {
            properties: {
              data: { $ref: "#/components/schemas/KnowledgePermanentDeleteBasketResult" }
            }
          }
        }
      }
    });
    expect(
      openApiDocument.paths["/admin/ai-estimator-knowledge/baskets/{basketId}"]
        ?.delete?.summary
    ).toBe("Permanently delete a knowledge Basket and everything in it");
  });

  it("documents exact workflow multipart contracts and separate worker security", () => {
    expect(
      openApiDocument.paths["/estimates/{estimateId}/design-uploads"]?.post
        ?.requestBody
    ).toMatchObject({
      required: true,
      content: {
        "multipart/form-data": {
          schema: { $ref: "#/components/schemas/DesignLayoutUploadRequest" }
        }
      },
      "x-lisno-schema-completeness": "exact"
    });
    expect(componentSchemas().DesignLayoutUploadRequest).toMatchObject({
      additionalProperties: false,
      required: ["file"],
      properties: { layoutType: { enum: ["layout_2d", "layout_3d"] } }
    });
    expect(openApiDocument.paths["/estimate-design-uploads/{uploadId}/layout-type"]?.patch?.requestBody).toMatchObject({
      content: { "application/json": { schema: { $ref: "#/components/schemas/DesignLayoutClassificationRequest" } } },
      "x-lisno-schema-completeness": "exact"
    });
    expect(componentSchemas().DesignLayoutClassificationRequest).toMatchObject({
      additionalProperties: false,
      required: ["layoutType", "expectedDesignPlanVersion", "idempotencyKey"],
      properties: {
        layoutType: { enum: ["layout_2d", "layout_3d"] },
        expectedDesignPlanVersion: { type: "integer", minimum: 0 },
        idempotencyKey: { minLength: 8, maxLength: 128 }
      }
    });
    expect(
      openApiDocument.paths[
        "/admin/design-plan-response-tasks/{roundId}/decision"
      ]?.post?.requestBody
    ).toMatchObject({
      content: {
        "multipart/form-data": {
          schema: {
            $ref: "#/components/schemas/DesignPlanProxyDecisionRequest"
          }
        }
      }
    });
    expect(
      openApiDocument.paths[
        "/admin/design-plan-response-tasks/{roundId}/email/retry"
      ]?.post
    ).toMatchObject({
      requestBody: {
        required: true,
        content: {
          "application/json": {
            schema: {
              $ref: "#/components/schemas/DesignPlanEmailRetryRequest"
            }
          }
        },
        "x-lisno-schema-completeness": "exact"
      },
      responses: {
        "2XX": {
          content: {
            "application/json": {
              schema: {
                properties: {
                  data: { $ref: "#/components/schemas/DesignPlanReviewTask" }
                }
              }
            }
          }
        }
      }
    });
    expect(
      openApiDocument.paths["/workflow-tasks/{taskId}"]?.patch?.requestBody
    ).toMatchObject({
      required: true,
      content: {
        "application/json": {
          schema: {
            $ref: "#/components/schemas/WorkflowTaskProgressRequest"
          }
        }
      },
      "x-lisno-schema-completeness": "exact"
    });
    expect(
      openApiDocument.paths["/workflow-tasks/{taskId}"]?.patch?.responses?.[
        "2XX"
      ]
    ).toMatchObject({
      content: {
        "application/json": {
          schema: {
            properties: {
              data: { $ref: "#/components/schemas/ProjectWorkflowTask" }
            }
          }
        }
      }
    });
    const designAttachment = openApiDocument.paths[
      "/admin/design-plan-response-tasks/{roundId}/attachments/{attachmentIndex}"
    ]?.get;
    expect(designAttachment?.parameters).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: "roundId", in: "path", required: true }),
      expect.objectContaining({
        name: "attachmentIndex",
        in: "path",
        required: true,
        schema: { type: "integer", minimum: 0 }
      })
    ]));
    expect(
      Object.keys(designAttachment?.responses?.["200"]?.content ?? {})
    ).toEqual(expect.arrayContaining([
      "application/pdf",
      "image/png",
      "image/heic"
    ]));
    expect(
      openApiDocument.paths["/internal/extraction-jobs/{jobId}/complete"]
        ?.post?.security
    ).toEqual([
      { workerBearerAuth: [], extractionClaimToken: [] }
    ]);
    expect(
      openApiDocument.paths["/leads/{leadId}/estimate/submit"]?.post
        ?.responses?.["2XX"]
    ).toMatchObject({
      content: { "application/json": expect.any(Object) }
    });

    const uploadResponses = openApiDocument.paths[
      "/estimates/{estimateId}/design-uploads"
    ]?.post?.responses;
    expect(uploadResponses?.["413"]).toEqual({
      $ref: "#/components/responses/PayloadTooLarge"
    });
    expect(uploadResponses?.["415"]).toEqual({
      $ref: "#/components/responses/UnsupportedMediaType"
    });

    const sourceContent = (
      openApiDocument.paths["/internal/extraction-jobs/{jobId}/source"]?.get
        ?.responses?.["200"]?.content as OpenApiObject
    );
    expect(Object.keys(sourceContent)).toEqual(expect.arrayContaining([
      "application/pdf",
      "image/png",
      "image/heic"
    ]));
    expect(
      openApiDocument.paths["/internal/extraction-jobs/claim"]?.post
        ?.responses?.["503"]
    ).toEqual({ $ref: "#/components/responses/ServiceUnavailable" });
    expect(
      openApiDocument.paths["/internal/extraction-jobs/{jobId}/complete"]
        ?.post?.responses?.["404"]
    ).toEqual({ $ref: "#/components/responses/NotFound" });
  });

  it("captures required bodies, conditional proof decisions, and worker payloads", () => {
    expect(openApiDocument.paths["/projects"]?.post?.requestBody).toMatchObject({
      required: true,
      "x-lisno-schema-completeness": "generic"
    });

    const schemas = componentSchemas();
    expect(schemas.DesignPlanProxyDecisionRequest?.oneOf).toHaveLength(2);
    expect(schemas.ExtractionCompletionRequest?.oneOf).toEqual([
      { $ref: "#/components/schemas/ProjectDesignCompletion" },
      { $ref: "#/components/schemas/EstimateDesignCompletion" }
    ]);
    expect(
      (schemas.ExtractionFailureRequest?.properties as OpenApiObject).code
    ).toMatchObject({
      enum: [
        "PDF_RENDER_FAILED",
        "OCR_FAILED",
        "INVALID_SOURCE",
        "RESULT_REJECTED"
      ]
    });
    expect(schemas.FileUploadRequest?.additionalProperties).toBe(false);
    expect(
      openApiDocument.paths[
        "/execution/section-worker-assignments/override"
      ]?.post
    ).toMatchObject({
      requestBody: {
        required: true,
        "x-lisno-schema-completeness": "exact",
        content: {
          "application/json": {
            schema: {
              $ref: "#/components/schemas/SectionWorkerAssignmentOverrideRequest"
            }
          }
        }
      },
      responses: {
        "2XX": {
          content: {
            "application/json": {
              schema: {
                properties: {
                  data: {
                    $ref: "#/components/schemas/ProjectWorkflowSectionAssignment"
                  }
                }
              }
            }
          }
        }
      }
    });
    expect(
      openApiDocument.paths[
        "/admin/projects/{projectId}/section-assignments"
      ]?.get?.responses?.["2XX"]
    ).toMatchObject({
      content: {
        "application/json": {
          schema: {
            properties: {
              data: {
                $ref: "#/components/schemas/ProjectWorkflowSectionAssignmentList"
              }
            }
          }
        }
      }
    });
    expect(schemas.SectionWorkerAssignmentOverrideRequest).toMatchObject({
      additionalProperties: false,
      required: [
        "projectId",
        "estimateId",
        "designPlanVersion",
        "sourceSectionId",
        "expectedRevision",
        "workerId"
      ],
      properties: {
        expectedRevision: { pattern: "^[a-f0-9]{64}$" },
        workerId: { nullable: true }
      }
    });
    const sectionAssignment = schemas.ProjectWorkflowSectionAssignment;
    const sectionProperties = sectionAssignment?.properties as OpenApiObject;
    expect(schemas.WorkerRole).toEqual({
      type: "string",
      enum: [
        "worker_electrician",
        "worker_plumber",
        "worker_carpenter",
        "worker_painter",
        "worker_civil",
        "worker_other"
      ]
    });
    expect(sectionAssignment?.additionalProperties).toBe(false);
    expect(sectionProperties.assigneeRole).toEqual({
      $ref: "#/components/schemas/WorkerRole"
    });
    expect(sectionProperties.revision).toMatchObject({
      pattern: "^[a-f0-9]{64}$"
    });
    const assignedWorkerProperties = (
      (sectionProperties.assignedWorker as OpenApiObject).properties
    ) as OpenApiObject;
    expect(assignedWorkerProperties).toMatchObject({
      active: { type: "boolean" }
    });
    expect(assignedWorkerProperties.role).toEqual({
      $ref: "#/components/schemas/WorkerRole"
    });
  });

  it("documents separate vendor commitment budgets without changing recorded finance meanings", () => {
    const schemas = componentSchemas();
    const project = schemas.ProjectFinanceCommitmentBudget;
    const portfolio = schemas.ProjectFinanceCommitmentPortfolioSummary;
    expect(project).toMatchObject({ type: "object", readOnly: true, additionalProperties: false });
    expect(portfolio).toMatchObject({ type: "object", readOnly: true, additionalProperties: false });
    const common = ["status", "reasonCodes", "approvedVendorNetPaise", "outstandingVendorCommitmentPaise", "budgetUsedPaise", "availableBudgetPaise"];
    expect(project?.required).toEqual(expect.arrayContaining([...common, "utilizationBps", "budgetStatus", "overBudget"]));
    expect(portfolio?.required).toEqual(expect.arrayContaining([...common, "unresolvedProjectCount", "overBudgetProjectCount"]));
    const properties = project?.properties as Record<string, OpenApiObject>;
    expect(properties.status?.enum).toEqual(["ready", "needs_reconciliation"]);
    expect(properties.reasonCodes).toMatchObject({ type: "array", uniqueItems: true, items: {
      type: "string", enum: ["unlinked_procurement_expense", "invalid_order_source", "invalid_expense_linkage"]
    } });
    for (const key of ["approvedVendorNetPaise", "outstandingVendorCommitmentPaise", "budgetUsedPaise"]) {
      expect(properties[key]).toMatchObject({ type: "integer", nullable: true, minimum: 0, maximum: Number.MAX_SAFE_INTEGER });
    }
    expect(properties.availableBudgetPaise).toMatchObject({ type: "integer", nullable: true, minimum: -Number.MAX_SAFE_INTEGER });
    expect(properties.budgetUsedPaise?.description).toContain("recordedCostPaise");
    expect(properties.budgetUsedPaise?.description).toContain("outstandingVendorCommitmentPaise");
    expect(properties.approvedVendorNetPaise?.description).toContain("excluding GST");
    expect(portfolio?.description).toContain("unresolved");
    expect(schemas.ProjectFinanceBucket?.required).toContain("commitmentBudget");
    expect(schemas.ProjectFinanceBucket).toHaveProperty("properties.commitmentBudget.$ref", "#/components/schemas/ProjectFinanceCommitmentBudget");
    expect(schemas.ProjectFinancePortfolioSummary?.required).toContain("commitmentBudget");
    expect(schemas.ProjectFinancePortfolioSummary).toHaveProperty("properties.commitmentBudget.$ref", "#/components/schemas/ProjectFinanceCommitmentPortfolioSummary");
    const parameters = openApiDocument.paths["/finance/projects"]?.get?.parameters as OpenApiObject[];
    expect(parameters.find(parameter => parameter.name === "budgetBasis")).toMatchObject({
      in: "query", required: false, schema: { type: "string", enum: ["recorded", "including_commitments"], default: "recorded" }
    });
    expect(schemas.ProjectFinanceBucket).toHaveProperty("properties.remainingBudgetPaise.description", expect.stringContaining("costBudgetPaise - recordedCostPaise"));
    expect(schemas.ProjectFinanceBucket).toHaveProperty("properties.currentProfitPaise.description", expect.stringContaining("approvedSubtotalPaise - recordedCostPaise"));
  });

  it("defines unambiguous Super Admin Finance labels and live calculations", () => {
    const schemas = componentSchemas();
    const bucket = schemas.ProjectFinanceBucket;
    const bucketProperties = bucket?.properties as Record<string, OpenApiObject>;
    const summary = schemas.ProjectFinancePortfolioSummary;
    const summaryProperties = summary?.properties as Record<string, OpenApiObject>;

    expect(bucket?.description).toContain(
      "not finalized actual profit until the project is closed"
    );
    expect(bucketProperties.approvedContractTotalPaise).toMatchObject({
      title: "Client-approved amount (including GST)",
      description: expect.stringContaining(
        "approvedSubtotalPaise + approvedGstPaise"
      )
    });
    expect(bucketProperties.targetProfitPaise).toMatchObject({
      title: "Target profit (20%)",
      description: expect.stringContaining("approvedSubtotalPaise x 20%")
    });
    expect(bucketProperties.costBudgetPaise).toMatchObject({
      title: "Cost budget (80%)",
      description: "approvedSubtotalPaise - targetProfitPaise."
    });
    expect(bucketProperties.currentProfitPaise).toMatchObject({
      title: "Current profit (live)",
      description: expect.stringContaining(
        "approvedSubtotalPaise - recordedCostPaise"
      )
    });
    expect(bucketProperties.overheadPaise).toMatchObject({
      title: "Recorded overheads",
      description: expect.stringContaining(
        "Deadline risk never fabricates or estimates a monetary overhead"
      )
    });
    expect(bucketProperties.deadlineStatus).toMatchObject({
      title: "Deadline risk status",
      description: expect.stringContaining("It does not change overheadPaise")
    });
    expect(bucketProperties.budgetStatus?.enum).toEqual(["over_budget", "at_risk", "within_budget", "no_budget"]);
    expect(bucketProperties.budgetApprovedAt?.description).toContain("Never the bucket materialization time");
    expect(bucketProperties.budgetUtilizationBps).toMatchObject({ type: "integer", nullable: true, minimum: 0 });
    expect(schemas.ProjectFinanceBucketPage?.required).toEqual(expect.arrayContaining(["filterOptions", "observedAt"]));
    const financeParameters = openApiDocument.paths["/finance/projects"]?.get?.parameters as Array<OpenApiObject>;
    expect(financeParameters.map(parameter => parameter.name)).toEqual(expect.arrayContaining([
      "limit", "offset", "search", "projectId", "clientId", "unlinkedClient", "budgetStatus", "financeStage", "projectStatus", "approvedFrom", "approvedTo"
    ]));

    expect(schemas.ProjectFinanceBucketPage?.description).toContain(
      "not only the current page"
    );
    expect(summary?.description).toContain(
      "all authorized projects with a Client-approved Estimate"
    );
    expect(summaryProperties.approvedContractTotalPaise).toMatchObject({
      title: "Accumulated Client-approved amount"
    });
    expect(summaryProperties.currentMarginBps?.description).toContain(
      "not an average of project margins"
    );
    expect(summaryProperties.overdueTaskCount?.description).toContain(
      "no automatic monetary overhead"
    );
  });

  it("documents high-value query and public error contracts", () => {
    const kpiParameters = openApiDocument.paths["/kpis/users/{userId}"]?.get
      ?.parameters as Array<OpenApiObject>;
    expect(kpiParameters).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: "from", required: true }),
      expect.objectContaining({ name: "to", required: true })
    ]));

    const invitationParameters = openApiDocument.paths[
      "/admin/user-invitations"
    ]?.get?.parameters as Array<OpenApiObject>;
    expect(invitationParameters.map((parameter) => parameter.name)).toEqual(
      expect.arrayContaining(["search", "role", "status", "deliveryStatus"])
    );
    const accessRequestParameters = openApiDocument.paths[
      "/access-requests/review"
    ]?.get?.parameters as Array<OpenApiObject>;
    expect(accessRequestParameters.map((parameter) => parameter.name)).toEqual(
      expect.arrayContaining(["limit", "offset", "status", "module"])
    );
    expect(
      openApiDocument.paths["/auth/user-invitations/inspect"]?.post
        ?.responses?.["410"]
    ).toEqual({ $ref: "#/components/responses/Gone" });
    expect(
      openApiDocument.paths["/auth/client-signup"]?.post?.responses?.["403"]
    ).toEqual({ $ref: "#/components/responses/Forbidden" });
    expect(openApiDocument.paths["/auth/client-signup"]?.post?.responses?.["201"]).toBeUndefined();
  });

  it("documents optional fulfillment setup and nullable hierarchy results for vendor classification requests", () => {
    const schemas = componentSchemas();
    expect(schemas.KnowledgeVendorBasketRequest).toMatchObject({
      required: expect.arrayContaining(["basketId", "subBasketId", "mainLineId"]),
      properties: { subBasketId: { type: "string", nullable: true }, mainLineId: { type: "string", nullable: true } }
    });
    expect(schemas.KnowledgeVendorBasketRequestDecision).toMatchObject({
      additionalProperties: false,
      required: ["decision", "expectedVersion", "idempotencyKey"],
      oneOf: [
        { properties: { decision: { enum: ["fulfill"] } } },
        { properties: { decision: { enum: ["reject"] } }, not: { required: ["configuration"] } }
      ],
      properties: { configuration: {
        additionalProperties: false,
        oneOf: [{ required: ["subBasketId"], not: { required: ["subBasketName"] } },
          { required: ["subBasketName"], not: { required: ["subBasketId"] } }],
        properties: { mainLineName: { type: "string", minLength: 1, maxLength: 240 } }
      } }
    });
  });

  it("does not expose persistence-only credential or storage fields", () => {
    const serialized = JSON.stringify(openApiDocument);

    for (const forbidden of [
      "passwordHash",
      "tokenHash",
      "storedFileReference",
      "clientEmailNormalized",
      "extractionClaimTokenHash"
    ]) {
      expect(serialized).not.toContain(forbidden);
    }
  });

  it("keeps unrelated unknown paths on the normal JSON 404 contract", async () => {
    const response = await request(app).get("/api-docs-unknown");

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: {
        code: "NOT_FOUND",
        message: "The requested resource was not found."
      }
    });
  });
});


describe("project number API documentation", () => {
  it("exposes a nullable read-only number in authorized Lead, Admin and estimate responses only", () => {
    const schemas = componentSchemas();
    for (const name of ["ProjectIntakeRecord", "NumberedEstimateRecord", "NullableNumberedEstimateRecord"]) {
      expect(schemas[name]).toHaveProperty("properties.projectNumber", expect.objectContaining({ type: "string", nullable: true, readOnly: true, example: "Lisno000001" }));
    }
    expect(schemas.AdminProjectInitiationRequest).not.toHaveProperty("properties.projectNumber");
    expect(schemas.EstimateInput).not.toHaveProperty("properties.projectNumber");
    const paths = openApiDocument.paths;
    expect(paths["/leads"]!.get!).toHaveProperty("responses.2XX.content.application/json.schema.properties.data.$ref", "#/components/schemas/ProjectLeadPage");
    expect(paths["/leads/{leadId}/estimate"]!.put!).toHaveProperty("responses.2XX.content.application/json.schema.properties.data.$ref", "#/components/schemas/NumberedEstimateRecord");
    expect(paths["/leads/{leadId}/estimate"]!.get!).toHaveProperty("responses.2XX.content.application/json.schema.properties.data.$ref", "#/components/schemas/NullableNumberedEstimateRecord");
    expect(paths["/estimates"]!.get!).toHaveProperty("responses.2XX.content.application/json.schema.properties.data.$ref", "#/components/schemas/NumberedEstimateList");
  });
});

it("documents scoped revision pagination, frozen detail, and original PDF availability", () => {
  const paths = openApiDocument.paths as Record<string, Record<string, OpenApiObject>>;
  const list = paths["/estimates/{estimateId}/revisions"]!.get!;
  expect(list.parameters).toContainEqual(expect.objectContaining({ name: "limit", in: "query", schema: expect.objectContaining({ minimum: 1, maximum: 50, default: 20 }) }));
  expect(list.parameters).toContainEqual(expect.objectContaining({ name: "cursor", in: "query" }));
  expect(list.responses["2XX"].content["application/json"].schema.properties.data.$ref).toBe("#/components/schemas/EstimateRevisionPage");
  expect(paths["/estimates/{estimateId}/revisions/{revisionId}"]!.get!.responses["2XX"].content["application/json"].schema.properties.data.$ref).toBe("#/components/schemas/EstimateRevisionDetail");
  const pdf = paths["/estimates/{estimateId}/revisions/{revisionId}/pdf"]!.get!;
  expect(pdf.responses["200"].content["application/pdf"]).toBeDefined();
  expect(pdf.responses["503"].$ref).toBe("#/components/responses/ServiceUnavailable");
});
