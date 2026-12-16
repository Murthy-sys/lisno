import { LEAD_FLOOR_PLAN_EXTENSIONS, LEAD_FLOOR_PLAN_MIME_TYPES } from "../contracts/project-initiation.js";

const ref = (name: string) => ({ $ref: `#/components/responses/${name}` });
const protectedErrors = {
  "400": ref("BadRequest"),
  "401": ref("AuthenticationRequired"),
  "403": ref("Forbidden"),
  "404": ref("NotFound"),
  "500": ref("InternalError")
};

export const LEAD_FLOOR_PLAN_SCHEMAS = {
  LeadFloorPlanSummary: {
    type: "object", additionalProperties: false,
    required: ["fileName", "mimeType", "sizeBytes", "uploadedAt"],
    description: "The Lead's single stored floor plan. The storage reference is never returned.",
    properties: {
      fileName: { type: "string", minLength: 1, maxLength: 255, description: "Sanitized base name of the uploaded file." },
      mimeType: { type: "string", enum: [...LEAD_FLOOR_PLAN_MIME_TYPES], description: "Type detected from the file signature." },
      sizeBytes: { type: "integer", minimum: 1 },
      uploadedAt: { type: "string", format: "date-time" }
    }
  },
  LeadFloorPlanResult: {
    type: "object", additionalProperties: false, required: ["floorPlan"],
    properties: { floorPlan: { $ref: "#/components/schemas/LeadFloorPlanSummary" } }
  },
  LeadFloorPlanUploadRequest: {
    type: "object", additionalProperties: false, required: ["file"],
    properties: {
      file: {
        type: "string", format: "binary",
        description: `Exactly one PDF, JPEG or PNG within the configured upload size limit. The filename extension (${LEAD_FLOOR_PLAN_EXTENSIONS.join(", ")}), the declared type and the file signature must agree. No other form fields are accepted.`
      }
    }
  }
};

export const LEAD_FLOOR_PLAN_REQUESTS = {
  "PUT /leads/:leadId/floor-plan": {
    required: true,
    content: { "multipart/form-data": { schema: { $ref: "#/components/schemas/LeadFloorPlanUploadRequest" } } },
    "x-lisno-schema-completeness": "exact"
  }
} as const;

export const LEAD_FLOOR_PLAN_OPERATIONS_WITHOUT_BODIES = ["DELETE /leads/:leadId/floor-plan"] as const;

export const LEAD_FLOOR_PLAN_SUMMARIES = {
  "PUT /leads/:leadId/floor-plan": "Upload or replace a Lead's floor plan",
  "GET /leads/:leadId/floor-plan": "Read a Lead's floor plan file",
  "DELETE /leads/:leadId/floor-plan": "Remove a Lead's floor plan"
} as const;

const dataResponse = (schemaName: string, description: string) => ({
  description,
  content: { "application/json": { schema: {
    type: "object", required: ["data"], properties: { data: { $ref: `#/components/schemas/${schemaName}` } }
  } } }
});

/** Complete response maps for the three floor plan operations; undefined for any other operation. */
export function leadFloorPlanResponsesFor(key: string): Readonly<Record<string, Readonly<Record<string, unknown>>>> | undefined {
  if (key === "PUT /leads/:leadId/floor-plan") return {
    "200": dataResponse("LeadFloorPlanResult", "Floor plan stored. Replacing deletes the previous file after the new reference is saved; a failed save leaves no stored file. Only the owning Sales user may upload; another Sales user's Lead returns 404."),
    ...protectedErrors,
    "413": ref("PayloadTooLarge"),
    "415": ref("UnsupportedMediaType")
  };
  if (key === "GET /leads/:leadId/floor-plan") return {
    "200": {
      description: "The stored file with its stored content type, Content-Disposition inline, Cache-Control private, no-store and X-Content-Type-Options nosniff. Readable by the owning Sales user, Admin and Super Admin; another Sales user's Lead, or a Lead without a floor plan, returns 404.",
      content: Object.fromEntries(LEAD_FLOOR_PLAN_MIME_TYPES.map((type) => [type, { schema: { type: "string", format: "binary" } }]))
    },
    ...protectedErrors
  };
  if (key === "DELETE /leads/:leadId/floor-plan") return {
    "200": { description: "Returns `{ data: { floorPlan: null } }`. Floor plan reference cleared and the stored file deleted. Only the owning Sales user may remove; 404 when the Lead has no floor plan." },
    ...protectedErrors
  };
  return undefined;
}
