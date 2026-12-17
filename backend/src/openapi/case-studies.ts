const str = { type: "string" },
  bool = { type: "boolean" },
  version = { type: "integer", minimum: 0 },
  tier = { ...str, enum: ["", "Functional", "Premium", "Signature"] },
  area = { type: "integer", nullable: true, minimum: 1, maximum: 50000 };
const shape = (properties: Record<string, unknown>) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const date = { ...str, description: "Calendar date YYYY-MM-DD or empty for drafts." };
const fields = {
  version,
  propertyType: { ...str, maxLength: 50 },
  area,
  builder: { ...str, maxLength: 160 },
  locality: { ...str, maxLength: 120 },
  tier,
  scope: { ...str, maxLength: 1200 },
  quote: { ...str, maxLength: 600 },
  valuePaise: { type: "integer", minimum: 1, nullable: true },
  plannedStart: date,
  plannedEnd: date,
  actualStart: date,
  actualEnd: date,
  consent: { ...str, enum: ["unknown", "yes", "no"] },
  ready: bool,
};
const locationFields = { city: str, locality: str, nearby: { type: "array", maxItems: 20, items: str } };
const record = { ...fields, missing: { type: "array", items: str }, id: str, before: bool, after: bool };
const ref = (name: string) => ({ $ref: "#/components/schemas/" + name });
export const CASE_STUDY_SCHEMAS = {
  CaseStudyInput: { ...shape(fields), properties: { ...fields, city: str } },
  CaseStudy: { ...shape(record), properties: { ...record, city: str, locked: bool } },
  CaseStudyPreference: { ...shape({ version, tier }), properties: { version, tier, ...locationFields } },
  CaseStudyList: shape({
    more: bool,
    items: {
      type: "array",
      items: { ...shape({ ...record, name: str }), properties: { ...record, city: str, name: str } },
    },
  }),
  CaseStudyMatches: shape({
    tier,
    version,
    ...locationFields,
    locationKnown: bool,
    budgetKnown: bool,
    items: {
      type: "array",
      maxItems: 3,
      items: shape({
        id: str,
        area,
        tier,
        propertyType: str,
        actualStart: date,
        actualEnd: date,
        similar: bool,
        proximity: { ...str, enum: ["exact", "nearby"] },
      }),
    },
  }),
};
const json = (schema: string) => ({
  required: true,
  content: { "application/json": { schema: ref(schema) } },
  "x-lisno-schema-completeness": "exact",
});
export const CASE_STUDY_REQUESTS = {
  "PUT /projects/:projectId/case-study": json("CaseStudyInput"),
  "PUT /projects/:projectId/case-study/:side": {
    required: true,
    content: {
      "multipart/form-data": {
        schema: shape({
          file: {
            type: "string",
            format: "binary",
            description: "JPEG or PNG up to 8 MiB and 32 MP, before or after.",
          },
        }),
      },
    },
    "x-lisno-schema-completeness": "exact",
  },
  "PUT /leads/:leadId/case-studies": json("CaseStudyPreference"),
};
export const CASE_STUDY_SUMMARIES = {
  "GET /projects/:projectId/case-study": "Read assigned project case study",
  "PUT /projects/:projectId/case-study": "Save draft or ready case study",
  "PUT /projects/:projectId/case-study/:side": "Replace before or after image and return to draft",
  "GET /case-studies": "Search internal case studies as Super Admin",
  "GET /leads/:leadId/case-studies": "Read eligible case studies for owned lead",
  "PUT /leads/:leadId/case-studies": "Record case study tier preference",
  "GET /case-studies/:id/photos/:side": "Read a protected before or after image",
} as const;
const param = (name: string, schema: Record<string, unknown> = str, required = false) => ({
  name,
  in: "query",
  required,
  schema,
});
export function caseStudyParametersFor(key: string) {
  if (key === "GET /case-studies")
    return [
      param("q"),
      param("propertyType"),
      param("location"),
      param("tier", tier),
      param("state", { ...str, enum: ["draft", "ready"] }),
      param("page", { type: "integer", minimum: 1, maximum: 10000 }),
    ];
  if (key === "PUT /projects/:projectId/case-study/:side")
    return [param("version", { type: "integer", minimum: 1 }, true)];
  if (key === "GET /case-studies/:id/photos/:side")
    return [param("leadId", { ...str, description: "Required for Sales. Eligibility is checked again." })];
  return [];
}
export function caseStudyResponsesFor(
  key: string,
): Readonly<Record<string, Readonly<Record<string, unknown>>>> | undefined {
  if (!Object.hasOwn(CASE_STUDY_SUMMARIES, key)) return;
  const schema =
    key === "GET /case-studies" ? "CaseStudyList" : key.includes("/leads/") ? "CaseStudyMatches" : "CaseStudy";
  const content = key.includes("/photos/")
    ? { "image/jpeg": { schema: { type: "string", format: "binary" } } }
    : { "application/json": { schema: shape({ data: ref(schema) }) } };
  return {
    "200": { description: "Authorized case study data", content },
    "400": { description: "Invalid fields or image" },
    "401": { description: "Sign in required" },
    "403": { description: "Forbidden" },
    "404": { description: "Record unavailable" },
    "409": { description: "Version conflict" },
    "413": { description: "Image too large" },
    "500": { description: "Internal error" },
  };
}
