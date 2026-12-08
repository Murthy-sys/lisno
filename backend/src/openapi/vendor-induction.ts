type Shape = Record<string, unknown>;
const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const object = (properties: Shape, required = Object.keys(properties)) => ({ type: "object", additionalProperties: false, properties, required });
const request = (name: string) => ({ required: true, "x-lisno-schema-completeness": "exact",
  content: { "application/json": { schema: ref(name) } } });
const id = { type: "string", minLength: 1 };
const dateTime = { type: "string", format: "date-time" };
const vendorType = { type: "string", enum: ["execution", "supplier"] };
const nullableText = { type: "string", nullable: true };
const nullableVersion = { type: "integer", minimum: 1, nullable: true };
const key = { type: "string", minLength: 8, maxLength: 128, pattern: "^[A-Za-z0-9_-]{8,128}$" };
const questions = { type: "array", maxItems: 100, items: ref("VendorInductionQuestion") };
const answers = { type: "array", maxItems: 100, items: ref("VendorInductionAnswer") };

export const VENDOR_INDUCTION_SCHEMAS: Readonly<Record<string, Shape>> = {
  VendorActivation: object({ lifecycleStatus: { type: "string", enum: ["active", "inactive", "archived"] },
    effectiveStatus: { type: "string", enum: ["active", "under_review", "inactive", "archived"] },
    gates: object({ inductionApproved: { type: "boolean" }, vendorSelfKpiComplete: { type: "boolean" },
      procurementKpiComplete: { type: "boolean" }, profileComplete: { type: "boolean" }, physicalAddressVerified: { type: "boolean" } }) }),
  VendorInductionOption: object({ id, label: { type: "string", minLength: 1, maxLength: 120 } }),
  VendorInductionCondition: object({ questionId: id, optionIds: { type: "array", minItems: 1, maxItems: 12, items: id } }),
  VendorInductionQuestion: object({ id, key: { type: "string", minLength: 1, maxLength: 64 },
    section: { type: "string", minLength: 1, maxLength: 120 }, prompt: { type: "string", minLength: 1, maxLength: 500 },
    helpText: { type: "string", nullable: true, maxLength: 1000 },
    type: { type: "string", enum: ["short_text", "paragraph", "number", "yes_no", "single_choice", "multi_choice", "email", "phone", "url", "date", "secure_text", "declaration", "file", "files", "multi_text"] },
    required: { type: "boolean" }, enabled: { type: "boolean" },
    options: { type: "array", maxItems: 12, items: ref("VendorInductionOption") },
    unit: { type: "string", nullable: true, maxLength: 40 }, min: { type: "number", nullable: true, minimum: 0 },
    max: { type: "number", nullable: true, minimum: 0 }, showIf: { allOf: [ref("VendorInductionCondition")], nullable: true } }),
  VendorInductionDraft: object({ version: { type: "integer", minimum: 1 }, vendorType, questions, updatedAt: dateTime }),
  VendorInductionQuestionnaire: object({ id, version: { type: "integer", minimum: 1 }, vendorType, questions, publishedAt: dateTime, template: {type: "string", enum: ["general_vendor_v1"]}, terms: object({version: id, content: {type:"string"}}) }, ["id", "version", "vendorType", "questions", "publishedAt"]),
  VendorInductionAnswer: object({ questionId: id, value: { oneOf: [{ type: "string", maxLength: 4000 },
    { type: "number", minimum: 0 }, { type: "boolean" }, { type: "array", maxItems: 12, items: id }] } }),
  VendorInductionSubmission: object({ id, requestId: id, questionnaireVersion: { type: "integer", minimum: 1 },
    questionnaire: ref("VendorInductionQuestionnaire"), answers, submittedAt: dateTime, attachments: {type:"array",items:ref("VendorInductionAttachment")} }, ["id","requestId","questionnaireVersion","questionnaire","answers","submittedAt"]),
  VendorInductionReview: object({ id, submissionId: id, decision: { type: "string", enum: ["approved", "changes_requested", "reopened", "rejected"] },
    reason: nullableText, actorId: id, reviewedAt: dateTime, version: { type: "integer", minimum: 1 }, verification: {type:"object",additionalProperties:{type:"string"}} }, ["id","submissionId","decision","reason","actorId","reviewedAt","version"]),
  VendorInductionRequestView: object({ status: { type: "string", enum: ["pending", "sent", "failed", "expired", "superseded", "consumed"] },
    version: { type: "integer", minimum: 1 }, requestedAt: dateTime, expiresAt: dateTime,
    sentAt: { ...dateTime, nullable: true }, canResendAt: { ...dateTime, nullable: true } }),
  VendorInductionStaffVendor: object({ id, name: { type: "string" }, vendorType: { ...vendorType, nullable: true }, emailAvailable: { type: "boolean" } }),
  VendorInductionHistory: object({ submissions: { type: "array", items: ref("VendorInductionSubmission") },
    reviews: { type: "array", items: ref("VendorInductionReview") } }),
  VendorInductionStaffDetail: object({ vendor: ref("VendorInductionStaffVendor"), activation: ref("VendorActivation"),
    draft: { allOf: [ref("VendorInductionDraft")], nullable: true },
    published: { allOf: [ref("VendorInductionQuestionnaire")], nullable: true },
    request: { allOf: [ref("VendorInductionRequestView")], nullable: true },
    requestEligibility: { type: "string", enum: ["ready", "no_published_questionnaire", "missing_profile", "pending", "cooldown", "awaiting_review", "approved", "archived"] },
    submission: { allOf: [ref("VendorInductionSubmission")], nullable: true },
    review: { allOf: [ref("VendorInductionReview")], nullable: true }, history: ref("VendorInductionHistory"), verificationQuestions: {type:"array",items:object({key:id,label:id,required:{type:"boolean"},options:{type:"array",items:id}})} }, ["vendor","activation","draft","published","request","requestEligibility","submission","review","history"]),
  VendorInductionDraftSaveInput: object({ expectedVersion: nullableVersion, idempotencyKey: key, vendorType, questions }),
  VendorInductionPublishInput: object({ expectedDraftVersion: { type: "integer", minimum: 1 }, idempotencyKey: key }),
  VendorInductionRequestInput: object({ expectedRequestVersion: nullableVersion, idempotencyKey: key, useStandardChecklist: {type:"boolean"} }, ["expectedRequestVersion","idempotencyKey"]),
  VendorInductionReviewInput: object({ submissionId: id, decision: { type: "string", enum: ["approved", "changes_requested", "rejected"] },
    reason: nullableText, expectedReviewVersion: nullableVersion, idempotencyKey: key, verification: {type:"object",additionalProperties:{type:"string"}} }, ["submissionId","decision","reason","expectedReviewVersion","idempotencyKey"]),
  VendorInductionReopenInput: object({ reason: { type: "string", minLength: 1, maxLength: 2000 },
    expectedReviewVersion: { type: "integer", minimum: 1 }, idempotencyKey: key }),
  VendorInductionPublicInspection: object({ vendor: ref("VendorKpiPublicVendor"), questionnaire: ref("VendorInductionQuestionnaire"),
    changeNote: nullableText, expiresAt: dateTime }),
  VendorInductionPublicInspectInput: object({ token: { type: "string" } }),
  VendorInductionPublicSubmitInput: object({ token: { type: "string" }, idempotencyKey: key, answers }),
  VendorInductionAttachment: object({id, questionId: id, filename: id, mimeType: id, sizeBytes: {type:"integer",minimum:1}}),
  VendorInductionBanking: object({accountNumber: id}),
  VendorInductionSubmissionReceipt: object({ submittedAt: dateTime })
};

export const VENDOR_INDUCTION_REQUESTS = {
  "PUT /procurement/vendor-inductions/:vendorId/draft": request("VendorInductionDraftSaveInput"),
  "POST /procurement/vendor-inductions/:vendorId/publish": request("VendorInductionPublishInput"),
  "POST /procurement/vendor-inductions/:vendorId/requests": request("VendorInductionRequestInput"),
  "POST /procurement/vendor-inductions/:vendorId/reviews": request("VendorInductionReviewInput"),
  "POST /procurement/vendor-inductions/:vendorId/reopen": request("VendorInductionReopenInput"),
  "POST /procurement/vendor-inductions/:vendorId/submissions/:submissionId/banking": {required:false, content:{"application/json":{schema:object({})}}},
  "POST /vendor-induction/attachments/:attachmentId/download": request("VendorInductionPublicInspectInput"),
  "POST /vendor-induction/attachments": {required:true, content:{"multipart/form-data":{schema:object({token:id, questionId:id, file:{type:"string",format:"binary"}})}}},
  "POST /vendor-induction/inspect": request("VendorInductionPublicInspectInput"),
  "POST /vendor-induction/submit": request("VendorInductionPublicSubmitInput")
};
export const VENDOR_INDUCTION_RESPONSES = {
  "POST /procurement/vendor-inductions/:vendorId/submissions/:submissionId/banking": "VendorInductionBanking",
  "GET /procurement/vendor-inductions/:vendorId": "VendorInductionStaffDetail",
  "PUT /procurement/vendor-inductions/:vendorId/draft": "VendorInductionStaffDetail",
  "POST /procurement/vendor-inductions/:vendorId/publish": "VendorInductionStaffDetail",
  "POST /procurement/vendor-inductions/:vendorId/requests": "VendorInductionStaffDetail",
  "POST /procurement/vendor-inductions/:vendorId/reviews": "VendorInductionStaffDetail",
  "POST /procurement/vendor-inductions/:vendorId/reopen": "VendorInductionStaffDetail"
};
