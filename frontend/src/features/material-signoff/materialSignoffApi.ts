import { apiClient } from "../../api/client";

export type MaterialStage = "designer" | "procurement" | "approval";
export type QuestionType = "text" | "textarea" | "number" | "currency" | "radio" | "checkbox" | "checkbox_group" | "select" | "multiselect" | "date" | "file" | "calculated";
export type Answer = string | boolean | number | string[];
export type Answers = Record<string, Answer>;
export type OptionsSource = "brands" | "materials" | "vendors";
export type MaterialOptions = Partial<Record<OptionsSource, Array<{ id: string; label: string; itemKeys?: string[] }>>>;
export type MaterialStatus = "draft" | "pending_designer_signoff" | "pending_procurement_review" | "procurement_clarification_required" | "pending_designer_approval" | "returned_to_procurement" | "approved_for_procurement" | "rejected" | "cancelled";
export type MaterialAction = "save_draft" | "submit_requirements" | "save_checklist" | "submit_checklist" | "acknowledge_checklist" | "request_clarification" | "submit_review" | "decide" | "withdraw";
export type MaterialDecision = "approve" | "reject" | "clarify";
export interface Question {
  id: string;
  stage: MaterialStage;
  label: string;
  type: QuestionType;
  helperText?: string;
  options?: Array<{ label: string; value: string | boolean }>;
  source?: OptionsSource;
  required?: boolean;
  conditions?: Array<{ id: string; value: string | boolean }>;
  conditionMode?: "any" | "all";
  requiredWhen?: Array<{ id: string; value: string | boolean }>;
  validation?: { min?: number; max?: number; maxLength?: number; maxItems?: number };
  enabled?: boolean;
  order?: number;
  defaultValue?: Answer;
  mustEqual?: string | boolean;
}
export type TemplateScopeKey = "mainBasketId" | "subBasketId" | "mainLineId" | "materialTypeId";
export type TemplateScope = Partial<Record<TemplateScopeKey, string>>;
export interface Template {
  id: string;
  scope?: TemplateScope;
  version: number;
  questions: Question[];
}
export interface TemplateRevision extends Template {
  scope: TemplateScope;
  status: "draft" | "published";
  actorId: string | null;
  updatedAt: string | null;
}
export type Specification = Array<{ label: string; value: string; unit?: string }>;
export interface Proposal {
  materialItemId: string;
  brandId?: string;
  description: string;
  brandName?: string;
  specification?: Specification | string;
  vendorId: string;
  vendorName: string;
  quantity: string | number;
  unit?: string;
  unitPricePaise: number;
  totalPaise: number;
  deliveryDate: string;
  variationPaise?: number | null;
  variationBps?: number | null;
  materialChanged: boolean;
  brandChanged: boolean;
  specificationChanged: boolean;
  priceReviewRequired: boolean;
  brandExceptionReasonRequired?: boolean;
}
export interface ItemHistory {
  version: number;
  batchVersion?: number;
  action: string;
  actorId: string;
  actorName?: string;
  actorRole: string;
  at: string;
  status: MaterialStatus;
  remarks?: string;
  answers?: Answers;
  stage?: MaterialStage;
  template?: Template;
  proposal?: Proposal;
}
export interface MaterialItem {
  key: string;
  sourceLineItemKey: string;
  mainLineId: string;
  materialItemId: string;
  materialRevisionId: string;
  description: string;
  brandId?: string;
  brandName?: string;
  materialTypeId?: string;
  materialTypeName?: string;
  basketName?: string;
  subBasketName?: string;
  mainLineName?: string;
  specification?: Specification | string;
  requiredQuantity: string;
  unit: string;
  manual?: boolean;
  approvedUnitPricePaise?: number | null;
  approvedTotalPaise?: number | null;
  status: MaterialStatus;
  answers?: Partial<Record<MaterialStage, Answers>>;
  templates?: Partial<Record<MaterialStage, Template>>;
  history?: ItemHistory[];
  proposal?: Proposal;
  allowedActions?: MaterialAction[];
  hasDraft?: boolean;
  followUpReason?: string;
}
export interface HandoverReceipt {
  submittedVersion: number;
  itemKeys?: string[];
  submittedBy: string;
  submittedAt: string;
  acknowledgedBy?: string;
  acknowledgedAt?: string;
}
export interface ProjectMaterialChecklist {
  template: Template;
  answers: Answers;
  canEdit: boolean;
  hasDraft?: boolean;
  blockingMaterialKeys?: string[];
  submitted?: { template: Template; answers: Answers };
}
export interface MaterialSignoffView {
  projectId: string;
  projectName?: string;
  designerName?: string;
  source: { status: string; digest?: string; reason?: string };
  items: MaterialItem[];
  manualCandidates?: MaterialItem[];
  projectChecklist?: ProjectMaterialChecklist;
  handover?: HandoverReceipt | null;
  handoverRequired?: boolean;
  canAcknowledge?: boolean;
  manualReviewsPending?: boolean;
  batch?: { version: number; status: MaterialStatus; updatedAt: string | null } | null;
  ready?: boolean;
  options?: MaterialOptions;
}
export interface MaterialQueueRow {
  projectId: string;
  projectName: string;
  designerName?: string | null;
  status: MaterialStatus;
  updatedAt: string;
  submittedAt?: string | null;
  materialCount?: number;
}
export interface MaterialCommand {
  action: MaterialAction;
  expectedVersion: number;
  sourceDigest: string;
  idempotencyKey: string;
  items?: Array<{ key: string; answers: Answers; manualQuantity?: string; manualUnit?: string }>;
  submittedVersion?: number;
  itemKey?: string;
  answers?: Answers;
  decision?: MaterialDecision;
  remarks?: string;
}

const path = (projectId: string) => `/projects/${encodeURIComponent(projectId)}/material-signoff`;
export const materialSignoffKeys = {
  detail: (projectId: string) => ["material-signoff", "project", projectId] as const,
  queue: ["material-signoff", "queue"] as const,
  templates: ["material-signoff", "templates"] as const
};
export function readMaterialSignoff(projectId: string, signal?: AbortSignal) {
  return apiClient.get<MaterialSignoffView>(path(projectId), { signal, showGlobalLoader: false });
}
export function readMaterialQueue(signal?: AbortSignal) {
  return apiClient.get<MaterialQueueRow[]>("/procurement/material-signoffs", { signal, showGlobalLoader: false });
}
export function submitMaterialCommand(projectId: string, command: MaterialCommand) {
  return apiClient.post<MaterialSignoffView>(`${path(projectId)}/actions`, command, { showGlobalLoader: false });
}
export function readMaterialItemHistory(projectId: string, itemKey: string, before: number | undefined, signal?: AbortSignal) {
  const query = before === undefined ? "" : `?before=${before}`;
  return apiClient.get<{ items: ItemHistory[]; nextBefore?: number }>(`${path(projectId)}/items/${encodeURIComponent(itemKey)}/history${query}`, { signal, showGlobalLoader: false });
}
export function readMaterialTemplates(signal?: AbortSignal) {
  return apiClient.get<TemplateRevision[]>("/material-signoff/templates", { signal, showGlobalLoader: false });
}
export function saveMaterialTemplate(input: { scope: TemplateScope; expectedVersion: number | null; questions: Question[]; idempotencyKey: string }) {
  return apiClient.put<TemplateRevision>("/material-signoff/templates", input);
}
export function publishMaterialTemplate(input: { id: string; expectedVersion: number; idempotencyKey: string }) {
  return apiClient.post<TemplateRevision>("/material-signoff/templates/publish", input);
}
export async function uploadMaterialEvidence(projectId: string, file: File) {
  const form = new FormData();
  form.append("file", file);
  return apiClient.postMultipart<{ id: string; filename: string }>(`${path(projectId)}/attachments`, form, { showGlobalLoader: false });
}
export function materialEvidencePath(projectId: string, id: string) {
  return `${path(projectId)}/attachments/${encodeURIComponent(id)}`;
}
