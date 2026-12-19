import { z } from "zod";
import { currentProposalScope, PROPOSAL_WORK_CATEGORIES, type ProposalScopeConfirmation, type ProposalWorkCategory } from "./estimate-proposal-scope.js";
import { readProjectNumber } from "./project-number.js";
import type { EstimateProposalMetadata, EstimateProposalTerms, ProposalPaymentStage } from "../../../shared/estimation/estimateProposal.js";

export { proposalPayments } from "./estimate-proposal-payments.js";
export type { EstimateProposalMetadata, EstimateProposalTerms, ProposalPaymentStage } from "../../../shared/estimation/estimateProposal.js";

const text = z.string().trim().min(1).max(2000);
const shortText = z.string().trim().min(1).max(200);
const section = z.object({ id: shortText, title: shortText, body: text }).strict();
const paymentStage = z.object({ id: shortText, title: shortText, trigger: text, description: text,
  basisPoints: z.number().int().positive().max(10_000) }).strict();
const termsSchema = z.object({
  designWorkingDays: z.number().int().positive().max(1000),
  executionWorkingDays: z.number().int().positive().max(1000),
  paymentDueWorkingDays: z.number().int().positive().max(365),
  validityDays: z.number().int().positive().max(365),
  paymentStages: z.array(paymentStage).length(5),
  clauses: z.array(section).min(1).max(16),
  materials: z.array(z.object({ area: shortText, specification: text }).strict()).min(1).max(16),
  exclusions: z.array(section).min(1).max(16),
  workflow: z.array(z.object({ id: shortText, title: shortText, timing: shortText,
    steps: z.array(text).min(1).max(8) }).strict()).length(4),
  changeReasons: z.array(section).min(1).max(8),
  company: z.object({ name: shortText, phone: shortText, email: z.string().email().max(200),
    website: shortText, social: shortText, studioAddress: text }).strict()
}).strict();

export const PROPOSAL_VALIDITY_DAYS = 15;
export const PROPOSAL_TIMING_PENDING = "To be confirmed after scope review";

const scopedTermsSchema = termsSchema.extend({
  categories: z.array(z.enum(PROPOSAL_WORK_CATEGORIES)).max(PROPOSAL_WORK_CATEGORIES.length),
  designApplicable: z.boolean(), executionApplicable: z.boolean(),
  designWorkingDays: termsSchema.shape.designWorkingDays.nullable(),
  executionWorkingDays: termsSchema.shape.executionWorkingDays.nullable(),
  materials: termsSchema.shape.materials.min(0),
  workflow: z.array(termsSchema.shape.workflow.element).min(1).max(4)
});

const metadata = {
  issuedAt: z.string().datetime({ offset: true }), validUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reference: shortText, preparedBy: shortText, signatoryName: shortText
};
const phases = (categories: readonly ProposalWorkCategory[]) => ({
  designApplicable: !categories.length || categories.includes("design"),
  executionApplicable: !categories.length || categories.some(category => category !== "design")
});
const timing = (days: number | null) => days === null ? PROPOSAL_TIMING_PENDING : days + (days === 1 ? " working day" : " working days");

// Historical documents retain their strict original shape and frozen wording.
export const estimateProposalSchema = z.discriminatedUnion("templateVersion", [
  z.object({ templateVersion: z.literal("lisno-proposal-v1"), defaultsVersion: z.literal(1), ...metadata, terms: termsSchema }).strict(),
  z.object({ templateVersion: z.literal("lisno-proposal-v2"), defaultsVersion: z.literal(2), ...metadata, terms: scopedTermsSchema }).strict()
]).superRefine((proposal, context) => {
  if (proposal.defaultsVersion === 2) {
    const terms = proposal.terms;
    const applicable = phases(terms.categories);
    if (new Set(terms.categories).size !== terms.categories.length ||
        terms.designApplicable !== applicable.designApplicable || terms.executionApplicable !== applicable.executionApplicable) {
      context.addIssue({ code: "custom", path: ["terms", "categories"], message: "Use unique scope categories and matching phases." });
    }
    for (const phase of ["design", "execution"] as const) {
      const row = terms.workflow.find(item => item.id === phase);
      const days = terms[`${phase}WorkingDays`];
      if ((!terms.categories.length && days !== null) ||
          (terms[`${phase}Applicable`] ? row?.timing !== timing(days) : row !== undefined || days !== null)) {
        context.addIssue({ code: "custom", path: ["terms", "workflow"], message: "Schedule and applicable phases must agree." });
      }
    }
  }
  const stages = proposal.terms.paymentStages;
  if (stages.reduce((sum, stage) => sum + stage.basisPoints, 0) !== 10_000 || new Set(stages.map(stage => stage.id)).size !== stages.length) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["terms", "paymentStages"], message: "Payment stages must have unique identities and total 100%." });
  }
  const canCheckValidity = Number.isFinite(Date.parse(proposal.issuedAt)) && Number.isInteger(proposal.terms.validityDays) &&
    proposal.terms.validityDays >= 1 && proposal.terms.validityDays <= 365;
  if (canCheckValidity && proposal.validUntil !== proposalValidityDate(proposal.issuedAt, proposal.terms.validityDays)) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["validUntil"], message: "Validity must match the issue date and frozen validity period." });
  }
  for (const key of ["clauses", "exclusions", "workflow", "changeReasons"] as const) {
    const rows = proposal.terms[key];
    if (new Set(rows.map(row => row.id)).size !== rows.length) context.addIssue({ code: z.ZodIssueCode.custom, path: ["terms", key], message: "Section identities must be unique." });
  }
});

type ProposalLine = Record<string, any>;
export interface EstimateProposalInput {
  issuedAt: Date;
  projectNumber?: string | null;
  estimateId: string;
  preparedBy?: string | null;
  lineItems?: readonly ProposalLine[];
  confirmation?: ProposalScopeConfirmation | null;
}

function paymentStages(carpentry: boolean, designOnly: boolean): ProposalPaymentStage[] {
  return [
    { id: "booking", title: "Booking advance", trigger: "On signing the agreement", description: "Confirms your project and reserves the team.", basisPoints: 1000 },
    { id: "scope", title: carpentry ? "Drawing approval" : "Scope approval",
      trigger: carpentry ? "On sign-off of the agreed drawings" : "On approval of the detailed scope",
      description: "Confirms the agreed work before it starts.", basisPoints: 4000 },
    { id: "readiness", title: designOnly ? "Design preparation" : carpentry ? "Pre-delivery" : "Site readiness",
      trigger: designOnly ? "Before preparing the agreed design" : carpentry ? "Before materials are sent to site" : "When the site is ready for the agreed work",
      description: designOnly ? "Confirms the design brief." : "Allows the team to schedule the next stage.", basisPoints: 2500 },
    { id: "completion", title: carpentry ? "Delivery" : "Work completion",
      trigger: carpentry ? "On delivery of the agreed carpentry, before installation" : "On completion of the agreed work",
      description: carpentry ? "We check the delivered items against the agreed scope." : "We review the completed work with you.", basisPoints: 2000 },
    { id: "handover", title: "Final handover", trigger: "At final handover",
      description: "We close the agreed work and hand it over to you.", basisPoints: 500 }
  ];
}

function visibleSpecifications(lines: readonly ProposalLine[]) {
  const rows = new Map<string, { area: string; specification: string }>();
  for (const line of lines) {
    if (!line.included || line.clientVisible === false || typeof line.specification !== "string") continue;
    const area = String(line.mainLineName || line.roomName || "").trim();
    const specification = line.specification.trim();
    // The room detail remains authoritative when a specification is too long for a summary.
    if (!area || !specification || area.length > 200 || specification.length > 2000) continue;
    rows.set(JSON.stringify([area, specification]), { area, specification });
  }
  return [...rows.values()].slice(0, 16);
}

function scopedTerms(input: EstimateProposalInput): EstimateProposalTerms {
  const lines = (input.lineItems ?? []).filter(line => line.included && line.clientVisible !== false);
  const confirmed = lines.length ? currentProposalScope(lines, input.confirmation) : undefined;
  const categories = confirmed?.categories ?? [];
  const { designApplicable, executionApplicable } = phases(categories);
  const designWorkingDays = designApplicable && categories.length ? confirmed?.designWorkingDays ?? null : null;
  const executionWorkingDays = executionApplicable && categories.length ? confirmed?.executionWorkingDays ?? null : null;
  const carpentry = categories.includes("carpentry");
  const workflow = [];
  if (designApplicable) workflow.push({ id: "design", title: "Design", timing: timing(designWorkingDays),
    steps: ["Review your brief and requirements", "Confirm any agreed design details with you"] });
  workflow.push({ id: "selection", title: "Scope approval", timing: "Before work starts",
    steps: ["Confirm the work and estimate", ...(carpentry ? ["Approve the agreed carpentry drawings"] : [])] });
  if (executionApplicable) workflow.push({ id: "execution", title: "Execution", timing: timing(executionWorkingDays),
    steps: ["Confirm site access and readiness", ...(carpentry ? ["Coordinate carpentry delivery and fitting"] : []),
      "Carry out the approved work", "Check progress with you"] });
  workflow.push({ id: "handover", title: "Handover", timing: "Completion",
    steps: ["Review the completed work together", "Resolve outstanding items in the agreed scope"] });
  return {
    designWorkingDays, executionWorkingDays, designApplicable, executionApplicable, categories,
    paymentDueWorkingDays: 3, validityDays: PROPOSAL_VALIDITY_DAYS,
    paymentStages: paymentStages(carpentry, !executionApplicable),
    clauses: [
      { id: "scope", title: "Scope", body: "This estimate covers the listed work. We will quote additions, removals or changes for your approval." },
      { id: "price", title: "Price and discount", body: "The price applies to the full scope. Removing items can change the price. Agreed discounts depend on payments arriving on schedule and cannot be transferred to other work." },
      { id: "payments", title: "Payments", body: "Each payment is due within 3 working days of its milestone. Late payments may pause work and move the timeline." },
      { id: "validity", title: "Validity", body: "After the validity date, we may update prices to reflect current rates." },
      ...(executionApplicable ? [{ id: "warranty", title: "Warranty", body: "Warranty coverage follows the terms agreed for each item in the approved scope." }] : [])
    ],
    materials: visibleSpecifications(lines),
    exclusions: [{ id: "other", title: "Work outside this estimate", body: "Any work beyond the listed scope requires a separate quote and your approval." }],
    workflow,
    changeReasons: [
      { id: "scope", title: "Changes to scope", body: "We review the cost and timing of changes with you before proceeding." },
      { id: "approval", title: "Approvals", body: "Later approvals can change the start date of the next stage." },
      ...(executionApplicable ? [{ id: "access", title: "Site access", body: "Changes to site access can affect the agreed schedule." }] : [])
    ],
    company: { name: "Lisno India Pvt Ltd", phone: "+91 98800 05076", email: "info@lisno.co.in", website: "lisno.co.in", social: "@lisnoindia",
      studioAddress: "3rd Floor, Varthur-Sarjapur Road, opp. Greenwood High School, Chikkavaderapura, Bengaluru 560087" }
  };
}

export function proposalValidityDate(issuedAt: string | Date, days: number): string {
  const instant = new Date(issuedAt);
  if (!Number.isFinite(instant.getTime()) || !Number.isInteger(days) || days < 1 || days > 365) throw new TypeError("Invalid proposal validity period.");
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(instant);
  const part = (type: string) => Number(parts.find(value => value.type === type)!.value);
  const expiry = new Date(Date.UTC(part("year"), part("month") - 1, part("day") + days));
  return expiry.toISOString().slice(0, 10);
}

export function createEstimateProposal(input: EstimateProposalInput): EstimateProposalMetadata {
  const projectNumber = readProjectNumber(input.projectNumber);
  return estimateProposalSchema.parse({
    templateVersion: "lisno-proposal-v2", defaultsVersion: 2,
    issuedAt: input.issuedAt.toISOString(), validUntil: proposalValidityDate(input.issuedAt, PROPOSAL_VALIDITY_DAYS),
    reference: projectNumber ?? input.estimateId, preparedBy: input.preparedBy?.trim() || "Team Lisno",
    signatoryName: "Authorized signatory", terms: scopedTerms(input)
  });
}

export function readEstimateProposal(value: unknown): EstimateProposalMetadata | null {
  const result = estimateProposalSchema.safeParse(value);
  return result.success ? result.data : null;
}
