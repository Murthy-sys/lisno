const str = { type: "string" },
  id = { ...str, minLength: 1, maxLength: 160 },
  date = { ...str, format: "date-time" };
const shape = (properties: Record<string, unknown>) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const group = (items: unknown) => ({ type: "array", items, minItems: 1, maxItems: 3 });
const studies = group(shape({ id, version: { type: "integer", minimum: 1 } }));
const proof = { ...str, pattern: "^[0-9a-f]{64}$" },
  previewedAt = { type: "integer", minimum: 0 };
const token = { ...str, pattern: "^[A-Za-z0-9_-]{43}$" };
const items = group(
  shape({
    scope: str,
    band: str,
    actualStart: str,
    actualEnd: str,
    plannedStart: str,
    plannedEnd: str,
    before: str,
    after: str,
  }),
);
const json = (schema: unknown) => ({ "application/json": { schema } });
const body = (schema: unknown) => ({
  required: true,
  content: json(schema),
  "x-lisno-schema-completeness": "exact" as const,
});
export const SHARE_SCHEMAS = {
  CasePresentation: shape({ items }),
  CaseSharePreview: shape({ items, studies, proof, previewedAt }),
  CaseShareIssued: shape({ id, token, expiresAt: date }),
  CaseShareRevoked: shape({ revoked: { type: "boolean" } }),
  CaseShareHistory: shape({
    links: { type: "array", items: shape({ id, count: { type: "integer" }, issuedAt: date, expiresAt: date }) },
    opens: { type: "array", items: shape({ id, openedAt: date }) },
  }),
};
export const shareOpenRequest = body(shape({ token, requestId: { ...str, format: "uuid" } }));
export const SHARE_REQUESTS = {
  "POST /leads/:leadId/case-shares/preview": body(shape({ ids: group(id) })),
  "POST /leads/:leadId/case-shares": body(
    shape({ studies, proof, previewedAt, reviewed: { type: "boolean", enum: [true] } }),
  ),
};
export const SHARE_SUMMARIES = {
  "GET /leads/:leadId/case-shares": "List unrevoked links and recent passive opens for an owned lead",
  "POST /leads/:leadId/case-shares/preview": "Review eligible client-safe case studies",
  "POST /leads/:leadId/case-shares": "Issue a seven-day case study link after review",
  "POST /leads/:leadId/case-shares/:shareId/revoke": "Revoke a case study link",
};
export function shareResponses(key: string) {
  if (!Object.hasOwn(SHARE_SUMMARIES, key)) return;
  const schema = key.startsWith("GET")
    ? "CaseShareHistory"
    : key.endsWith("/preview")
      ? "CaseSharePreview"
      : key.endsWith("/revoke")
        ? "CaseShareRevoked"
        : "CaseShareIssued";
  return {
    "200": {
      description: "Authorized presentation data",
      content: json(shape({ data: { $ref: "#/components/schemas/" + schema } })),
    },
    "400": { description: "Invalid input" },
    "401": { description: "Sign in required" },
    "403": { description: "Forbidden" },
    "404": { description: "Unavailable" },
    "500": { description: "Internal error" },
  };
}
