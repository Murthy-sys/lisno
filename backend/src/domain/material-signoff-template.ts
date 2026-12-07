import { z } from "zod";
import { ApiError } from "../middleware/errors.js";
import { MAX_FINANCE_AMOUNT_PAISE } from "./project-finance.js";

const identifier = z.string().trim().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.:-]*$/).max(160);
const questionId = z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]*$/).max(70);
const optionValue = z.union([z.string().trim().min(1).max(160), z.boolean()]);
const condition = z.object({
  id: z.string().regex(/^\$?[a-zA-Z][a-zA-Z0-9_]*$/).max(70),
  value: optionValue,
}).strict();
const number = z.number().finite();

export const materialSignoffTemplateScopeSchema = z.object({
  mainBasketId: identifier.optional(),
  subBasketId: identifier.optional(),
  mainLineId: identifier.optional(),
  materialTypeId: identifier.optional(),
}).strict();

export const materialSignoffStageSchema = z.enum(["designer", "procurement", "approval"]);
export type MaterialSignoffStage = z.infer<typeof materialSignoffStageSchema>;
export type MaterialSignoffTemplateScope = z.infer<typeof materialSignoffTemplateScopeSchema>;
export type MaterialSignoffAnswer = string | boolean | number | string[];

export const materialSignoffQuestionSchema = z.object({
  id: questionId,
  stage: materialSignoffStageSchema,
  label: z.string().trim().min(1).max(300),
  helperText: z.string().trim().max(600).optional(),
  type: z.enum(["text", "textarea", "number", "currency", "radio", "checkbox", "checkbox_group", "select", "multiselect", "date", "file", "calculated"]),
  options: z.array(z.object({ label: z.string().trim().min(1).max(160), value: optionValue }).strict()).min(2).max(50).optional(),
  source: z.enum(["brands", "materials", "vendors"]).optional(),
  required: z.boolean().optional(),
  conditions: z.array(condition).min(1).max(10).optional(),
  conditionMode: z.enum(["all", "any"]).optional(),
  requiredWhen: z.array(condition).min(1).max(10).optional(),
  enabled: z.boolean().optional(),
  order: z.number().int().min(0).max(1_000).optional(),
  defaultValue: z.union([z.string().max(6_000), z.boolean(), number, z.array(z.string().max(160)).max(100)]).optional(),
  mustEqual: optionValue.optional(),
  validation: z.object({
    min: number.optional(),
    max: number.optional(),
    maxLength: z.number().int().min(1).max(6_000).optional(),
    maxItems: z.number().int().min(1).max(100).optional(),
  }).strict().optional(),
}).strict();

export type MaterialSignoffQuestion = z.infer<typeof materialSignoffQuestionSchema>;
export type MaterialSignoffTemplate = {
  id: string;
  version: number;
  scope: MaterialSignoffTemplateScope;
  questions: MaterialSignoffQuestion[];
};

const key = z.string().trim().min(8).max(120);
const version = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
export const materialSignoffTemplateInputSchema = z.object({
  scope: materialSignoffTemplateScopeSchema,
  expectedVersion: version.nullable(),
  idempotencyKey: key,
  questions: z.array(materialSignoffQuestionSchema).min(1).max(120),
}).strict();
export const materialSignoffTemplatePublishSchema = z.object({
  id: identifier, expectedVersion: version, idempotencyKey: key,
}).strict();
export type MaterialSignoffTemplateInput = z.infer<typeof materialSignoffTemplateInputSchema>;
export type MaterialSignoffTemplatePublish = z.infer<typeof materialSignoffTemplatePublishSchema>;

type AnswerContext = {
  options?: Partial<Record<NonNullable<MaterialSignoffQuestion["source"]>, readonly string[]>>;
  calculated?: Record<string, number>;
  conditions?: Record<string, string | boolean>;
};

function options(...entries: Array<[string | boolean, string]>) {
  return entries.map(([value, label]) => ({ value, label }));
}

const yesNo = options([true, "Yes"], [false, "No"]);
const approveReject = options(["approve", "Approve"], ["reject", "Reject"]);
const yesNoNa = options(["yes", "Yes"], ["no", "No"], ["na", "Not applicable"]);
const availability = options(["available", "Available"], ["partial", "Partially available"], ["unavailable", "Not available"]);
const question = (stage: MaterialSignoffStage) =>
  (id: string, label: string, type: MaterialSignoffQuestion["type"], detail: Partial<MaterialSignoffQuestion> = {}): MaterialSignoffQuestion =>
    ({ id, stage, label, type, required: true, ...detail });
const d = question("designer");
const p = question("procurement");
const a = question("approval");
const when = (id: string, value: string | boolean) => [{ id, value }];

const initialQuestions: MaterialSignoffQuestion[] = [
  d("D01", "Is the design finalized for this material?", "radio", { options: yesNo, mustEqual: true }),
  d("D02", "Is the material specification finalized?", "radio", { options: yesNo, mustEqual: true }),
  d("D03", "Is the selected material brand mandatory?", "radio", { options: options(["mandatory", "Mandatory"], ["preferred", "Preferred"], ["any_approved", "Any approved brand"]) }),
  d("D04", "Are alternative brands acceptable?", "radio", { options: yesNo }),
  d("D05", "Which alternative brands are acceptable?", "multiselect", { source: "brands", conditions: when("D04", true) }),
  d("D06", "Is the specified material finish finalized?", "radio", { options: yesNoNa }),
  d("D07", "Are dimensions and measurements verified?", "radio", { options: yesNo }),
  d("D08", "Is the required quantity verified?", "radio", { options: yesNo }),
  d("D09", "Is a physical sample required before procurement?", "radio", { options: yesNo }),
  d("D10", "What reference documents are available?", "checkbox_group", { required: false, options: options(["images", "Images"], ["pdf", "PDF"], ["technical_drawing", "Technical drawing"], ["sample_reference", "Sample reference"], ["other", "Other"]) }),
  d("D11", "Are there special installation or handling instructions?", "radio", { options: yesNo }),
  d("D12", "Additional instructions for Procurement", "textarea", { conditions: when("D11", true) }),
  d("D13", "Upload final material references", "file", { required: false, helperText: "Images, PDF or documents" }),
  d("D14", "Designer signoff confirmation", "checkbox", { helperText: "I confirm that these specifications are final and ready for procurement.", mustEqual: true }),
  p("P01", "Is the specified material available?", "radio", { options: availability }),
  p("P01_unavailable_reason", "Reason the material is unavailable", "textarea", { conditions: when("P01", "unavailable") }),
  p("P02", "Is the specified brand available?", "radio", { options: options(["available", "Available"], ["unavailable", "Not available"]) }),
  p("P03", "Is the requested quantity available?", "radio", { options: options(["full", "Fully available"], ["partial", "Partially available"], ["unavailable", "Not available"]) }),
  p("P03_available_quantity", "Available quantity", "number", { conditions: [{ id: "P01", value: "partial" }, { id: "P03", value: "partial" }], conditionMode: "any" }),
  p("P03_pending_quantity", "Pending quantity", "number", { conditions: [{ id: "P01", value: "partial" }, { id: "P03", value: "partial" }], conditionMode: "any" }),
  p("P04", "Does the available material match Designer specifications?", "radio", { options: options(["exact", "Exact match"], ["partial", "Partial match"], ["none", "No match"]) }),
  p("P05", "Is the material available from an approved vendor?", "radio", { options: yesNo }),
  p("P06", "Can the material be delivered within the required timeline?", "radio", { options: options(["yes", "Yes"], ["no", "No"], ["pending", "Requires confirmation"]) }),
  p("P06_delivery_explanation", "Delivery explanation", "textarea", { conditions: [{ id: "P06", value: "no" }, { id: "P06", value: "pending" }], conditionMode: "any" }),
  p("P07", "Is the quoted price within the approved budget?", "radio", { options: yesNo }),
  p("P08", "Is there a price variation?", "radio", { options: options(["none", "No variation"], ["increase", "Price increased"], ["decrease", "Price decreased"], ["unavailable", "No comparable approved price"]) }),
  p("P09", "Proposed procurement quantity", "number"),
  p("P10", "Expected unit price", "currency"),
  p("P11", "Expected total material cost", "calculated"),
  p("P12", "Expected delivery date", "date"),
  p("P13", "Vendor selection", "select", { source: "vendors" }),
  p("P14", "Is material substitution required?", "radio", { options: yesNo }),
  p("P15", "Reason for substitution", "select", { conditions: when("P14", true), options: options(["out_of_stock", "Out of stock"], ["brand_unavailable", "Brand unavailable"], ["cost_issue", "Cost issue"], ["delivery_delay", "Delivery delay"], ["specification_issue", "Specification issue"], ["other", "Other"]) }),
  p("P16", "Proposed alternative material or brand", "select", { conditions: when("P14", true), source: "materials" }),
  p("P16_specification", "Proposed specification changes", "textarea", { conditions: [{ id: "P04", value: "partial" }, { id: "P04", value: "none" }], conditionMode: "any" }),
  p("P17", "Procurement remarks", "textarea", { required: false, requiredWhen: when("P01", "unavailable") }),
  p("P18", "Upload quotation or supporting documents", "file", { required: false, helperText: "Quotation, product datasheet, vendor confirmation or other supporting documents" }),
  p("P20_sample_verified", "Has the required sample been verified?", "radio", { conditions: when("$sampleRequired", true), options: yesNo }),
  p("P19", "Procurement signoff confirmation", "checkbox", { helperText: "I confirm procurement feasibility has been verified.", mustEqual: true }),
  a("A01", "Do you approve the proposed material?", "radio", { conditions: when("$materialChanged", true), options: [...approveReject, { value: "clarify", label: "Request clarification" }] }),
  a("A02", "Do you approve the proposed brand?", "radio", { conditions: when("$brandChanged", true), options: approveReject }),
  a("A03", "Do you approve the proposed specification changes?", "radio", { conditions: when("$specificationChanged", true), options: [...approveReject, { value: "na", label: "Not applicable" }] }),
  a("A04", "Do you approve the proposed price variation?", "radio", { conditions: when("$priceReviewRequired", true), options: [...approveReject, { value: "discuss", label: "Needs discussion" }] }),
  a("A05", "Do you approve the proposed delivery timeline?", "radio", { options: approveReject }),
  a("A06", "Designer remarks", "textarea", { required: false, requiredWhen: [{ id: "$decision", value: "reject" }, { id: "$decision", value: "clarify" }] }),
  a("A07", "Final approval confirmation", "checkbox", { conditions: when("$decision", "approve"), helperText: "I approve the procurement proposal for this material.", mustEqual: true }),
];

export function defaultMaterialSignoffTemplate(): MaterialSignoffTemplate {
  return {
    id: "material-signoff-default-v1", version: 1, scope: {},
    questions: structuredClone(initialQuestions).map((entry, index) => ({ ...entry, enabled: true, order: index + 1 })),
  };
}

const supportedContextIds = new Set(["$sampleRequired", "$materialChanged", "$brandChanged", "$specificationChanged", "$priceReviewRequired", "$decision"]);
const choiceTypes = new Set<MaterialSignoffQuestion["type"]>(["radio", "select", "multiselect", "checkbox_group"]);
const listTypes = new Set<MaterialSignoffQuestion["type"]>(["multiselect", "checkbox_group", "file"]);
const singleChoiceTypes = new Set<MaterialSignoffQuestion["type"]>(["radio", "select"]);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
});

function fail(message: string): never {
  throw new ApiError(400, "VALIDATION_ERROR", message);
}

const responseOptions = (item: MaterialSignoffQuestion, context: AnswerContext): readonly (string | boolean)[] => item.source
  ? context.options?.[item.source] ?? []
  : item.options?.map(option => option.value) ?? [];

function validateValue(question: MaterialSignoffQuestion, raw: unknown, context: AnswerContext): MaterialSignoffAnswer {
  const limits = question.validation;
  const error = () => fail(`Enter a valid answer for ${question.id}.`);
  switch (question.type) {
    case "text":
    case "textarea": {
      const max = limits?.maxLength ?? (question.type === "text" ? 500 : 6_000);
      if (typeof raw !== "string" || !raw.trim() || raw.trim().length > max) return error();
      return raw.trim();
    }
    case "date":
      if (!date.safeParse(raw).success || typeof raw !== "string") return error();
      return raw;
    case "checkbox":
      if (typeof raw !== "boolean") return error();
      return raw;
    case "number":
    case "currency":
    case "calculated": {
      const min = limits?.min ?? 0;
      const max = limits?.max ?? MAX_FINANCE_AMOUNT_PAISE;
      if (typeof raw !== "number" || !Number.isFinite(raw) || raw < min || raw > max) return error();
      if (question.type !== "number" && !Number.isSafeInteger(raw)) return error();
      return raw;
    }
    case "radio":
    case "select":
      if ((typeof raw !== "string" && typeof raw !== "boolean") || !responseOptions(question, context).includes(raw)) return error();
      return raw;
    case "multiselect":
    case "checkbox_group":
    case "file": {
      if (!Array.isArray(raw) || raw.length > (limits?.maxItems ?? 50) || new Set(raw).size !== raw.length) return error();
      const accepted = responseOptions(question, context);
      if (!raw.every(value => typeof value === "string" && (question.type === "file" ? identifier.safeParse(value).success : accepted.includes(value)))) return error();
      return raw as string[];
    }
  }
}

function validateQuestionDefinition(item: MaterialSignoffQuestion, byId: ReadonlyMap<string, MaterialSignoffQuestion>) {
  if (choiceTypes.has(item.type) !== Boolean(item.options || item.source) || item.options && item.source) fail(`Verify choices for ${item.id}.`);
  if (item.source && !["select", "multiselect"].includes(item.type)) fail(`Use a dropdown for configured choices on ${item.id}.`);
  if (item.options && (new Set(item.options.map(option => option.value)).size !== item.options.length ||
    listTypes.has(item.type) && item.options.some(option => typeof option.value !== "string"))) fail(`Verify distinct choices for ${item.id}.`);
  if (item.type === "calculated" && item.id !== "P11") fail(`Choose a supported calculation for ${item.id}.`);
  if (item.mustEqual !== undefined && item.type !== "checkbox" && !singleChoiceTypes.has(item.type)) fail(`Use an exact answer rule only for a single choice on ${item.id}.`);
  if (item.mustEqual !== undefined) validateValue(item, item.mustEqual, {});
  if (item.defaultValue !== undefined) {
    if (item.source || item.type === "file" || item.type === "calculated") fail(`Remove the default value for ${item.id}.`);
    validateValue(item, item.defaultValue, {});
  }
  const { min, max, maxLength, maxItems } = item.validation ?? {};
  if ((min !== undefined || max !== undefined) && !["number", "currency", "calculated"].includes(item.type) ||
    min !== undefined && (min < 0 || min > (max ?? MAX_FINANCE_AMOUNT_PAISE)) ||
    max !== undefined && (max < 0 || max > MAX_FINANCE_AMOUNT_PAISE) ||
    maxLength !== undefined && !["text", "textarea"].includes(item.type) ||
    maxItems !== undefined && !listTypes.has(item.type)) fail(`Verify the validation limits for ${item.id}.`);
  for (const dependency of [...item.conditions ?? [], ...item.requiredWhen ?? []]) {
    if (dependency.id.startsWith("$")) {
      if (!supportedContextIds.has(dependency.id)) fail(`Unknown contextual condition on ${item.id}.`);
      continue;
    }
    const source = byId.get(dependency.id);
    if (!source || source.enabled === false || source.stage !== item.stage || source.type !== "checkbox" && !singleChoiceTypes.has(source.type)) {
      fail(`Choose an active question in the same stage for the condition on ${item.id}.`);
    }
    if (source.source) fail(`A configured choice cannot control ${item.id}.`);
    validateValue(source, dependency.value, {});
  }
}

/** Operational questions keep their answer contract when a category changes its wording or placement. */
export function validateMaterialSignoffQuestions(input: readonly MaterialSignoffQuestion[]): MaterialSignoffQuestion[] {
  const parsed = z.array(materialSignoffQuestionSchema).min(initialQuestions.length).max(120).safeParse(input);
  if (!parsed.success) fail("Review the material signoff template fields.");
  const byId = new Map(parsed.data.map(item => [item.id, item]));
  if (byId.size !== parsed.data.length) fail("Question IDs must be unique.");
  for (const expected of initialQuestions.filter(item => item.required || item.requiredWhen)) {
    const item = byId.get(expected.id);
    if (!item || item.enabled === false || item.stage !== expected.stage || item.type !== expected.type ||
      item.source !== expected.source || item.mustEqual !== expected.mustEqual || Boolean(item.required) !== Boolean(expected.required) ||
      JSON.stringify(item.conditions ?? []) !== JSON.stringify(expected.conditions ?? []) ||
      JSON.stringify(item.requiredWhen ?? []) !== JSON.stringify(expected.requiredWhen ?? []) ||
      (item.conditionMode ?? "all") !== (expected.conditionMode ?? "all") ||
      JSON.stringify(item.options?.map(row => row.value)) !== JSON.stringify(expected.options?.map(row => row.value))) {
      fail(`Keep the operational answer and validation rules for ${expected.id}.`);
    }
  }
  for (const item of parsed.data) validateQuestionDefinition(item, byId);
  const visiting = new Set<string>();
  const completed = new Set<string>();
  function visit(item: MaterialSignoffQuestion) {
    if (completed.has(item.id)) return;
    if (visiting.has(item.id)) fail(`Conditions create a dependency loop at ${item.id}.`);
    visiting.add(item.id);
    for (const dependency of [...item.conditions ?? [], ...item.requiredWhen ?? []]) {
      const referenced = byId.get(dependency.id);
      if (referenced) visit(referenced);
    }
    visiting.delete(item.id);
    completed.add(item.id);
  }
  parsed.data.forEach(visit);
  return parsed.data.map((item, index) => ({ ...item, enabled: item.enabled ?? true, order: item.order ?? index + 1 }))
    .sort((left, right) => (left.order ?? 0) - (right.order ?? 0) || left.id.localeCompare(right.id));
}

/** Values submitted for hidden questions are discarded, and calculated answers always come from the server. */
export function validateMaterialSignoffAnswers(template: MaterialSignoffTemplate, stage: MaterialSignoffStage,
  answers: Readonly<Record<string, unknown>>, context: AnswerContext = {}): Record<string, MaterialSignoffAnswer> {
  const questions = template.questions.filter(item => item.stage === stage);
  const byId = new Map(questions.map(item => [item.id, item]));
  for (const id of Object.keys(answers)) if (!byId.has(id)) fail(`Unknown ${stage} question ${id}.`);

  const result: Record<string, MaterialSignoffAnswer> = {};
  const visible = new Map<string, boolean>();
  function matches(rule: z.infer<typeof condition>) {
    if (rule.id.startsWith("$")) {
      const contextId = rule.id.slice(1);
      return Object.hasOwn(context.conditions ?? {}, contextId) && context.conditions?.[contextId] === rule.value;
    }
    const source = byId.get(rule.id);
    if (!source || !isVisible(source)) return false;
    const raw = Object.hasOwn(answers, rule.id) ? answers[rule.id] : source.defaultValue;
    return raw === rule.value;
  }
  function isVisible(item: MaterialSignoffQuestion): boolean {
    const previous = visible.get(item.id);
    if (previous !== undefined) return previous;
    const rules = item.conditions;
    // The published graph is acyclic. Fail closed on an invalid historical cycle.
    visible.set(item.id, false);
    const next = item.enabled !== false &&
      (!rules?.length || (item.conditionMode === "any" ? rules.some(matches) : rules.every(matches)));
    visible.set(item.id, next);
    return next;
  }
  for (const item of questions) {
    if (!isVisible(item)) continue;
    // The workflow may calculate the amount after validating its inputs.
    if (item.type === "calculated" && !Object.hasOwn(context.calculated ?? {}, item.id)) continue;
    const raw = item.type === "calculated" ? context.calculated?.[item.id] :
      Object.hasOwn(answers, item.id) ? answers[item.id] : item.defaultValue;
    if (raw === undefined || raw === null || typeof raw === "string" && !raw.trim() || Array.isArray(raw) && !raw.length) {
      if (item.required || item.requiredWhen?.some(matches)) fail(`Answer ${item.id} before submitting.`);
      continue;
    }
    const value = validateValue(item, raw, context);
    if (item.mustEqual !== undefined && value !== item.mustEqual) fail(`Confirm ${item.id} before submitting.`);
    result[item.id] = value;
  }
  return result;
}
