import { calculateWorkflowTimelines, defaultWorkflowTimelines, type UpdateWorkflowTimelines } from "../../../../shared/projects/workflowTimelines";
import { enterpriseBasketRecommendations } from "./enterprisePMEstimateData";
import { createEnterprisePMEstimates } from "./enterprisePMEstimateData";
import { createEnterpriseComponentAmounts } from "./enterpriseComponentAmountsData";
import type { EstimateDraft, EstimateDraftInput } from "../../features/leads/leadsApi";
import type { EstimateInHousePreviewLine } from "../../../../shared/estimation/estimateComponentPricing";
import { tokenStorage } from "../../api/client";
import { ROLE_CODES, type Role, type PermissionCode } from "../../api/authorization-contract";
import { authorizationFor } from "../authFixtures";
import { enterpriseDataFor, enterpriseProcurementQuoteFor, enterpriseStandardBasketForRates,
  type EnterpriseProjectRate } from "./enterpriseRoutes";
import type { SaveBasketBaseRateInput, SavedBasketBaseRate } from "../../features/procurement/procurementBasketApi";
import type { KnowledgePreviewRequest } from "../../features/ai-estimator-knowledge/knowledgeApi";
import type { KnowledgePreview } from "../../features/ai-estimator-knowledge/knowledgeTypes";
import { createEnterpriseEstimateModes } from "./enterpriseEstimateModesData";
import { chatTestPage, chatTestPolicy, chatTestSummary } from "../../features/messages/projectChatFixtures";
import { createEnterpriseMessages } from "./enterpriseMessagesData";
import { createEnterpriseProjectManager } from "./enterpriseProjectManagerData";
import { createEnterpriseDesignerAssignments, createEnterpriseDesignerInbox } from "./enterpriseDesignerAssignmentsData";
import { createEnterpriseKeyCollection } from "./enterpriseKeyCollectionData";
import * as knowledge from "./enterpriseKnowledgeData";
import type { KnowledgeSectionUpdate } from "../../features/ai-estimator-knowledge/knowledgeApi";
import type { KnowledgeJsonObject } from "../../features/ai-estimator-knowledge/knowledgeTypes";

export type EnterpriseState = "populated" | "empty" | "error" | "denied" | "loading" | "mutation-error";
export interface EnterpriseScenario { route: string; role: Role; state: EnterpriseState; }
export interface EnterpriseRequest { method: string; path: string; status: number; unexpected: boolean; }
const extraPermissions: Partial<Record<Role, readonly PermissionCode[]>> = {
  super_admin: ["estimation.client_response_tasks.read", "estimation.client_response_tasks.decide", "estimation.client_response_proof.read", "projects.design_workflow.read", "projects.design_workflow.payments.read", "access_request.review.decide", "project_access_grant.revoke", "procurement.purchase_orders.read", "procurement.purchase_orders.approve", "procurement.project_completion.decide"],
  admin: ["design.plan_assignment.manage", "design.plan_response_tasks.read", "estimation.client_response_tasks.read", "estimation.client_response_tasks.decide", "projects.design_workflow.read"],
  designer: ["projects.design_workflow.read"],
  procurement: ["procurement.purchase_orders.read", "procurement.purchase_orders.manage", "procurement.progress.read", "procurement.vendor_work.media.read"],
  vendor: ["procurement.vendor_work.update", "procurement.vendor_work.media.read", "procurement.vendor_work.media.upload", "execution.tracker.read"],
  client: ["projects.design_workflow.read", "projects.design_workflow.act", "procurement.client_work.read", "procurement.client_work.decide", "procurement.vendor_work.media.read"],
  site_manager: ["procurement.progress.read", "procurement.vendor_work.media.read"],
};
export function readEnterpriseScenario(search: string): EnterpriseScenario {
  const params = new URLSearchParams(search);
  const requestedRole = params.get("role") ?? "super_admin";
  const requestedState = params.get("state") ?? "populated";
  const route = params.get("route") ?? "/admin/dashboard";
  if (!route.startsWith("/") || route.startsWith("//")) throw new Error("QA route must be a local path.");
  if (!ROLE_CODES.includes(requestedRole as Role)) throw new Error("Unknown synthetic QA role.");
  if (!["populated", "empty", "error", "denied", "loading", "mutation-error"].includes(requestedState)) throw new Error("Unknown synthetic QA state.");
  return { route, role: requestedRole as Role, state: requestedState as EnterpriseState };
}
function failure(status: number, code: string, message: string) { return Response.json({ error: { code, message } }, { status }); }

type InHouseSettings = NonNullable<KnowledgePreviewRequest["modeCalculation"]>;
type InHouseResult = NonNullable<KnowledgePreview["modeCalculation"]>;

function divideHalfUp(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n) throw new Error("Synthetic QA received an invalid calculation denominator.");
  return (numerator + denominator / 2n) / denominator;
}

function parseScaledDecimal(value: string, scale: number): bigint {
  if (!Number.isInteger(scale) || scale < 0 || scale > 18) throw new Error("Synthetic QA received an invalid quantity scale.");
  const match = /^(0|[1-9]\d*)(?:\.(\d+))?$/u.exec(value);
  const fraction = match?.[2] ?? "";
  if (!match || fraction.length > scale) throw new Error("Synthetic QA received an invalid decimal quantity.");
  const factor = 10n ** BigInt(scale);
  return BigInt(match[1]!) * factor + BigInt(fraction.padEnd(scale, "0") || "0");
}

function inHouseModePreview(
  settings: InHouseSettings,
  request: Pick<KnowledgePreviewRequest, "quantity" | "quantityScale" | "modeCalculationMarkupBasis" | "modeCalculationDiscountBps">
): InHouseResult {
  const quantity = request.quantity ?? "0";
  const quantityScaled = parseScaledDecimal(quantity, request.quantityScale);
  const limitScaled = parseScaledDecimal(settings.lowQuantityLimit, request.quantityScale);
  const factor = 10n ** BigInt(request.quantityScale);
  const impactBps = settings.impactBps ?? 1_000;
  const appliedImpactBps = quantityScaled <= limitScaled ? impactBps : 0;
  const revisedUnitRate = divideHalfUp(BigInt(settings.baseRatePaise) * BigInt(10_000 + appliedImpactBps), 10_000n);
  const revisedAmount = divideHalfUp(revisedUnitRate * quantityScaled, factor);
  const priceAt = (marginBps: number) => divideHalfUp(revisedAmount * 10_000n, 10_000n - BigInt(marginBps));
  const floorPrice = priceAt(settings.minimumMarkupBps);
  const selectedMargin = request.modeCalculationMarkupBasis === "minimum"
    ? settings.minimumMarkupBps
    : settings.startingMarkupBps;
  const totalBeforeDiscount = priceAt(selectedMargin);
  const maximumDiscount = totalBeforeDiscount === 0n
    ? 0n
    : ((totalBeforeDiscount - floorPrice) * 10_000n) / totalBeforeDiscount;
  const discountBps = request.modeCalculationDiscountBps ?? 0;
  if (discountBps < 0 || BigInt(discountBps) > maximumDiscount) {
    throw new Error("Discount exceeds the synthetic In-house selling-price floor.");
  }
  const discountAmount = divideHalfUp(totalBeforeDiscount * BigInt(discountBps), 10_000n);
  const total = totalBeforeDiscount - discountAmount;
  const asNumber = (value: bigint) => {
    const number = Number(value);
    if (!Number.isSafeInteger(number) || number < 0) throw new Error("Synthetic In-house result exceeds the safe money range.");
    return number;
  };
  return {
    revisedUnitRatePaise: asNumber(revisedUnitRate),
    revisedAmountPaise: asNumber(revisedAmount),
    floorPricePaise: asNumber(floorPrice),
    maximumDiscountBps: asNumber(maximumDiscount),
    discountBasis: "selling_price",
    totalPaise: asNumber(total),
    appliedImpactBps,
    ...(request.modeCalculationDiscountBps !== undefined ? { discount: {
      rateBps: discountBps,
      totalBeforeDiscountPaise: asNumber(totalBeforeDiscount),
      amountPaise: asNumber(discountAmount)
    } } : {})
  };
}

function inHousePreview(input: KnowledgePreviewRequest): KnowledgePreview {
  const common = {
    quantity: input.quantity,
    quantityScale: input.quantityScale,
    modeCalculationMarkupBasis: input.modeCalculationMarkupBasis,
    modeCalculationDiscountBps: input.modeCalculationDiscountBps
  };
  const modeCalculation = input.modeCalculation
    ? inHouseModePreview(input.modeCalculation, common)
    : undefined;
  const inHouseCalculation = input.inHouseCalculation
    ? (() => {
      const labor = inHouseModePreview(input.inHouseCalculation.labor, common);
      const material = inHouseModePreview(input.inHouseCalculation.material, common);
      return { labor, material, totalPaise: labor.totalPaise + material.totalPaise };
    })()
    : undefined;
  if (!modeCalculation && !inHouseCalculation) throw new Error("Synthetic QA expected an In-house preview request.");
  return {
    formulaVersion: "knowledge-preview-v1",
    effectivePriceVersionId: null,
    taxVersionId: null,
    effectiveUnitRatePaise: null,
    adjustedUnitRate: null,
    requiredQuantity: null,
    procurementQuantity: null,
    vendorPreTax: null,
    vendorTax: null,
    vendorTotal: null,
    startMargin: null,
    bottomMargin: null,
    pmcMarkup: null,
    duration: null,
    ...(modeCalculation ? { modeCalculation } : {}),
    ...(inHouseCalculation ? { inHouseCalculation } : {})
  };
}

async function jsonBody(input: RequestInfo | URL, init?: RequestInit): Promise<unknown> {
  if (typeof init?.body === "string") return JSON.parse(init.body);
  if (input instanceof Request) return input.clone().json();
  throw new Error("Synthetic QA expected a JSON request body.");
}

export function installEnterpriseTransport(scenario: EnterpriseScenario) {
  const requests: EnterpriseRequest[] = [];
  let workflowTimelines = defaultWorkflowTimelines();
  const scenarioParams = new URL(scenario.route, window.location.origin).searchParams;
  const keyCollection = createEnterpriseKeyCollection(scenarioParams.get("qaKeyCollection"));
  const designerAssignments = scenarioParams.get("qaDesignerAssignments") === "ready" ? createEnterpriseDesignerAssignments(scenario.state === "empty") : null;
  const designerInbox = createEnterpriseDesignerInbox(scenario.state === "empty" ? 0 : scenarioParams.get("qaDesignerInbox") === "pages" ? 21 : scenarioParams.get("qaDesignerInbox") === "ready" ? 2 : 0);
  const updateDesignerInbox = (event: Event) => {
    const detail = (event as CustomEvent<{ state: string }>).detail;
    if (detail) designerInbox.update(detail.state);
  };
  if (scenario.role === "designer") window.addEventListener("enterprise-qa-designer-inbox", updateDesignerInbox);
  const acceptDesignerRequest = (event: Event) => {
    const detail = (event as CustomEvent<{ projectId: string; designerId: string }>).detail;
    if (detail) designerAssignments?.accept(detail.projectId, detail.designerId);
  };
  if (designerAssignments) window.addEventListener("enterprise-qa-designer-accept", acceptDesignerRequest);
  const overviewDefaults = scenarioParams.get("qaOverview") === "defaults";
  const overviewPath = "/admin/ai-estimator-knowledge/main-lines/line-1/revisions/revision-1/sections/overview";
  let overviewSection = knowledge.section("overview", { uomId: knowledge.squareFoot.id, surfaceIds: [knowledge.wallSurface.id], clientVisible: true, applicableTiers: ["signature"] });
  let overviewAggregateVersion = knowledge.item.version;
  const projectManager = scenario.role === "site_manager" && scenarioParams.get("qaProjectDashboard") === "ready"
    ? createEnterpriseProjectManager({ empty: scenario.state === "empty", paging: scenarioParams.get("qaProjectDashboardPaging") === "ready", detail: scenarioParams.get("qaProjectDetail") === "ready" }) : null;
  const pmEstimates = scenario.role === "site_manager" && scenarioParams.get("qaPMEstimates") === "ready"
    ? createEnterprisePMEstimates(scenario.state === "empty", scenarioParams.get("qaPMLinks")) : null;
  const updatePMVendorLinks = (event: Event) => pmEstimates?.setLinkState((event as CustomEvent<{ state?: string }>).detail?.state);
  if (pmEstimates) window.addEventListener("enterprise-qa-pm-vendor-links", updatePMVendorLinks);
  let projectManagerState: "ready" | "error" | "denied" = "ready";
  const updateProjectManagerState = (event: Event) => {
    const state = (event as CustomEvent<{ state?: string }>).detail?.state;
    if (state === "ready" || state === "error" || state === "denied") projectManagerState = state;
  };
  if (projectManager) window.addEventListener("enterprise-qa-project-manager", updateProjectManagerState);
  const messages = scenarioParams.get("qaMessages") === "ready" ? createEnterpriseMessages({ role: scenario.role, state: scenario.state, writable: scenarioParams.get("qaChatHours") !== "closed" }) : null;
  const componentAmounts = scenarioParams.get("qaComponentAmounts") === "ready" ? createEnterpriseComponentAmounts() : null;
  let componentPreviewFailure = false;
  const componentPreviewState = (event: Event) => { componentPreviewFailure = (event as CustomEvent<{ fail?: boolean }>).detail?.fail === true; };
  if (componentAmounts) window.addEventListener("enterprise-qa-component-preview", componentPreviewState);
  const estimateModesReady = scenarioParams.get("qaEstimateModes") === "ready";
  const estimateModes = estimateModesReady && scenario.state === "populated"
    ? createEnterpriseEstimateModes({ basketCards: scenarioParams.get("qaBasketCards") === "ready",
      recommendationScroll: scenarioParams.get("qaRecommendationScroll") === "ready" }) : null;
  const recommendationChatReady = Boolean(estimateModes && scenarioParams.get("qaRecommendationScroll") === "ready" && scenario.role === "estimator_sales");
  const chatSummary = chatTestSummary({
    project: { id: "project-1", name: (enterpriseDataFor("/leads/lead-1", new URLSearchParams(), scenario) as { projectName: string }).projectName, status: "active" },
    counts: { openCritical: 0, openImportant: 0, unread: 0, unreadMentions: 0 }, participantCount: 1,
    cursor: "synthetic-estimator-chat", lastReadSequence: 0, latestMessageSequence: 0,
    capabilities: { canSend: false, canManageParticipants: false, canManageIssues: false, canRenameProject: false }
  });
  const chatStreamStops = new Set<() => void>();
  const readProjectManager = (path: string, params: URLSearchParams): unknown => {
    if (scenario.role !== "site_manager") return undefined;
    if (path === "/notifications") return { items: [], unreadCount: 0, pagination: { limit: 20, offset: 0, total: 0, hasMore: false } };
    const populated = pmEstimates?.read(path, params) ?? projectManager?.read(path, params);
    if (populated !== undefined) {
      if (projectManagerState === "error") return failure(503, "SYNTHETIC_UNAVAILABLE", "Synthetic QA: project refresh failed.");
      if (projectManagerState === "denied") return failure(404, "PM_NOT_FOUND", "Synthetic QA: your project assignment changed.");
      return populated;
    }
    if (path === "/project-manager/projects") return { items: [], total: 0,
      counts: { active: 0, atRisk: 0, critical: 0, setup: 0, onTrack: 0, incomplete: 0 },
      alerts: [], alertTotal: 0, calculatedAt: "2026-10-27T09:00:00.000Z" };
    return undefined;
  };
  const readRecommendationChat = (path: string): unknown => {
    if (!recommendationChatReady) return undefined;
    if (path === "/chat/availability") return { timezone: "Asia/Kolkata", writable: false, nextOpenAt: null, nextChangeAt: "2099-01-01T00:00:00.000Z" };
    if (path === "/projects/project-1/chat") return chatSummary;
    if (path === "/notifications") return { items: [], unreadCount: 0, pagination: { limit: 20, offset: 0, total: 0, hasMore: false } };
    if (path === "/project-messages") return { items: [{ ...chatSummary, lastMessageAt: null }], pagination: { limit: 30, offset: 0, total: 1, hasMore: false } };
    if (path === "/projects/project-1/chat/messages") return { ...chatTestPage([]), snapshotCursor: chatSummary.cursor };
    if (path === "/projects/project-1/chat/action-types") return { items: [], canCreate: false };
    if (path === "/projects/project-1/chat/participants") return { items: [{ id: "estimator_sales-1", name: "Synthetic workspace reviewer", role: "estimator_sales",
      sources: [{ kind: "estimate_assignment", id: "estimate-1" }], selection: null }], setupWarnings: [] };
    if (path === "/projects/project-1/chat/attachment-policy") return { ...chatTestPolicy(), enabled: false, capabilities: { canUpload: false, canRecord: false } };
    return undefined;
  };
  const updateEstimateConfiguration = (event: Event) => estimateModes?.updateConfiguration((event as CustomEvent<unknown>).detail);
  if (estimateModes) window.addEventListener("enterprise-qa-estimate-mode-rates", updateEstimateConfiguration);
  const projectRates = new Map<string, EnterpriseProjectRate>();
  const savedRateRequests = new Map<string, { signature: string; response: SavedBasketBaseRate }>();
  const originals = { fetch: window.fetch, get: tokenStorage.get, set: tokenStorage.set, clear: tokenStorage.clear, open: XMLHttpRequest.prototype.open, send: XMLHttpRequest.prototype.send, setRequestHeader: XMLHttpRequest.prototype.setRequestHeader, abort: XMLHttpRequest.prototype.abort };
  const publicRoute = /^\/(login|signup|forgot-password|reset-password|accept-invitation)(?:\?|$)/.test(scenario.route);
  let token: string | null = publicRoute ? null : "synthetic-enterprise-session";
  tokenStorage.get = () => token;
  tokenStorage.set = (next) => { token = next; };
  tokenStorage.clear = () => { token = null; };
  const alert = document.createElement("pre");
  alert.dataset.enterpriseTransportError = "true";
  alert.hidden = true;
  alert.setAttribute("role", "alert");
  Object.assign(alert.style, { whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxInlineSize: "100%" });
  // The diagnostics sibling stays outside the product DOM and appears only on unexpected traffic.
  document.body.append(alert);
  const log = (method: string, path: string, status: number, unexpected = false) => {
    requests.push({ method, path, status, unexpected });
    if (unexpected) { alert.hidden = false; alert.textContent = `Synthetic QA blocked unexpected request: ${method} ${path}`; }
  };
  window.fetch = async (input, init) => {
    const raw = input instanceof Request ? input.url : String(input);
    const url = new URL(raw, window.location.origin);
    const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    const path = url.pathname.replace(/^\/api\/v1(?=\/|$)/, "");
    if (path === "/admin/workflow-timelines") {
      if (scenario.role !== "super_admin" || scenario.state === "denied") { log(method, path, 403); return failure(403, "FORBIDDEN", "Super Admin access is required."); }
      if (method === "GET" && scenario.state === "error") { log(method, path, 503); return failure(503, "SYNTHETIC_UNAVAILABLE", "Timeline settings could not be loaded."); }
      if (method === "GET" && scenario.state === "loading") {
        log(method, path, 0);
        return new Promise<Response>((_resolve, reject) => {
          const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined);
          if (signal?.aborted) reject(new DOMException("Aborted", "AbortError"));
          else signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
        });
      }
      if (method === "PUT") {
        const body = await jsonBody(input, init) as UpdateWorkflowTimelines;
        if (scenario.state === "mutation-error" || body.expectedVersion !== workflowTimelines.version) {
          log(method, path, 409); return failure(409, "WORKFLOW_TIMELINES_VERSION_CONFLICT", "Timeline configuration changed. Reload the latest values before saving again.");
        }
        const occurredAt = "2026-11-27T09:00:00.000Z";
        workflowTimelines = { version: workflowTimelines.version + 1, bases: body.bases, matrices: calculateWorkflowTimelines(body.bases), createdAt: workflowTimelines.createdAt ?? occurredAt, updatedAt: occurredAt, updatedById: "synthetic-super-admin" };
      }
      if (method === "GET" || method === "PUT") { log(method, path, 200); return Response.json({ data: workflowTimelines }); }
    }
    if (path === "/designer/key-collection-reminders" && (scenario.role !== "designer" || scenario.state === "denied")) {
      log(method, path, 403); return failure(403, "FORBIDDEN", "Designer access is required.");
    }
    const inboxDecision = path.match(/^\/designer\/assignment-requests\/([^/]+)\/decision$/);
    if (path === "/designer/assignment-requests" || inboxDecision) {
      if (scenario.role !== "designer" || scenario.state === "denied") { log(method, path, 403); return failure(403, "FORBIDDEN", "Designer access is required."); }
      if (method === "POST" && inboxDecision) {
        if (scenario.state === "mutation-error") { log(method, path, 409); return failure(409, "SYNTHETIC_CONFLICT", "This request changed or has closed. Refresh the assignment."); }
        const data = designerInbox.decide(inboxDecision[1]!, await jsonBody(input, init));
        log(method, path, data instanceof Response ? data.status : 200);
        return data instanceof Response ? data : Response.json({ data });
      }
    }
    if (designerAssignments && method !== "GET" && /^\/admin\/projects\/[^/]+\/designer-assignment-requests(?:\/[^/]+\/cancel)?$/.test(path)) {
      if (scenario.role !== "super_admin" || scenario.state === "denied") { log(method, path, 403); return failure(403, "FORBIDDEN", "Super Admin access is required."); }
      if (scenario.state === "mutation-error") { log(method, path, 409); return failure(409, "SYNTHETIC_CONFLICT", "The assignment request changed. Refresh the assignment."); }
      const data = designerAssignments.mutate(method, path, await jsonBody(input, init));
      if (data !== undefined) { log(method, path, data instanceof Response ? data.status : 200); return data instanceof Response ? data : Response.json({ data }); }
    }
    if (messages) {
      const stream = method === "GET" ? messages.stream(path, init?.signal ?? (input instanceof Request ? input.signal : undefined)) : undefined;
      if (stream) { log(method, path, stream.status); return stream; }
      const data = method === "GET" ? messages.read(path, url.searchParams) : messages.mutate(method, path, await jsonBody(input, init));
      if (data !== undefined) {
        if (method === "GET" && scenario.state === "loading") {
          log(method, path, 0);
          return new Promise<Response>((_resolve, reject) => {
            const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined);
            if (signal?.aborted) reject(new DOMException("Aborted", "AbortError"));
            else signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
          });
        }
        if (method === "GET" && scenario.state === "error") { log(method, path, 503); return failure(503, "SYNTHETIC_UNAVAILABLE", "Synthetic QA: this information could not be loaded."); }
        log(method, path, data instanceof Response ? data.status : 200);
        return data instanceof Response ? data : Response.json({ data });
      }
    }
    const inHouseReady = new URL(scenario.route, window.location.origin).searchParams.get("qaInHouse") === "ready";
    const procurementModesReady = new URL(scenario.route, window.location.origin).searchParams.get("qaProcurementModes") === "ready";
    const standardBasketReady = new URL(scenario.route, window.location.origin).searchParams.get("qaStandardBasket") === "ready";
    if (componentAmounts && method === "POST" && path === "/leads/lead-1/estimate/in-house-preview") {
      if (scenario.role !== "estimator_sales") { log(method, path, 403); return failure(403, "FORBIDDEN", "Estimator access is required."); }
      if (componentPreviewFailure) { log(method, path, 503); return failure(503, "SYNTHETIC_UNAVAILABLE", "Synthetic component preview unavailable."); }
      const data = componentAmounts.preview(await jsonBody(input, init) as { lines: EstimateInHousePreviewLine[] });
      log(method, path, 200); return Response.json({ data });
    }
    if (componentAmounts && method === "PUT" && path === "/leads/lead-1/estimate") {
      if (scenario.role !== "estimator_sales") { log(method, path, 403); return failure(403, "FORBIDDEN", "Estimator access is required."); }
      try { const data = componentAmounts.save(await jsonBody(input, init) as EstimateDraftInput); log(method, path, 200); return Response.json({ data }); }
      catch (error) { log(method, path, 409); return failure(409, "SYNTHETIC_VERSION_CONFLICT", String(error)); }
    }
    if (method === "PUT" && path === "/leads/lead-1/estimate" && estimateModes) {
      if (scenario.role !== "estimator_sales") { log(method, path, 403); return failure(403, "FORBIDDEN", "Estimator access is required."); }
      try {
        const data = estimateModes.save(await jsonBody(input, init));
        log(method, path, 200);
        return Response.json({ data });
      } catch (error) {
        log(method, path, 422);
        return failure(422, "INVALID_SYNTHETIC_ESTIMATE", error instanceof Error ? error.message : "Synthetic estimate save failed.");
      }
    }
    if (method === "POST" && path === "/admin/ai-estimator-knowledge/preview" && inHouseReady) {
      try {
        const data = inHousePreview(await jsonBody(input, init) as KnowledgePreviewRequest);
        log(method, path, 200);
        return Response.json({ data });
      } catch (error) {
        log(method, path, 422);
        return failure(422, "INVALID_BASIS_POINTS", error instanceof Error ? error.message : "Synthetic In-house preview failed.");
      }
    }
    if (method === "POST" && path === "/procurement/projects/project-one/purchase-order-requests/quote" && procurementModesReady && scenario.state === "populated") {
      try {
        const data = enterpriseProcurementQuoteFor(await jsonBody(input, init));
        log(method, path, 200);
        return Response.json({ data });
      } catch (error) {
        log(method, path, 422);
        return failure(422, "INVALID_SYNTHETIC_QUOTE", error instanceof Error ? error.message : "Synthetic procurement quote failed.");
      }
    }
    if (method === "PUT" && path === "/procurement/projects/project-one/baskets/basket-carpentry/base-rate" &&
      standardBasketReady && scenario.state === "populated") {
      let body: SaveBasketBaseRateInput;
      try { body = await jsonBody(input, init) as SaveBasketBaseRateInput; }
      catch { log(method, path, 422); return failure(422, "INVALID_PROJECT_RATE", "Enter a valid project Base amount."); }
      if (scenario.role !== "procurement") { log(method, path, 403); return failure(403, "FORBIDDEN", "Procurement access is required."); }
      const current = enterpriseStandardBasketForRates(projectRates);
      const line = current.lines.find((item) => item.sourceLineItemKey === body.sourceLineItemKey);
      const sourceMatches = body.expectedEstimateSource?.estimateId === current.estimateSource.estimateId &&
        body.expectedEstimateSource.estimateVersion === current.estimateSource.estimateVersion &&
        body.expectedEstimateSource.estimateReviewRoundId === current.estimateSource.estimateReviewRoundId;
      if (!line || !sourceMatches || !body.idempotencyKey || !Number.isSafeInteger(body.expectedVersion) ||
        body.baseRatePaise !== null && (!Number.isSafeInteger(body.baseRatePaise) || body.baseRatePaise < 0 || body.baseRatePaise > 9_000_000_000_000)) {
        log(method, path, 422); return failure(422, "INVALID_PROJECT_RATE", "Enter a valid project Base amount.");
      }
      const signature = JSON.stringify(body);
      const replay = savedRateRequests.get(body.idempotencyKey);
      if (replay) {
        if (replay.signature !== signature) { log(method, path, 409); return failure(409, "IDEMPOTENCY_CONFLICT", "This save request was already used for a different amount."); }
        log(method, path, 200); return Response.json({ data: replay.response });
      }
      if (body.expectedPreparationDigest !== current.preparationDigest || body.expectedVersion !== line.projectRate.version) {
        log(method, path, 409); return failure(409, "PROJECT_RATE_VERSION_CONFLICT", "The basket amount changed. Refresh the basket.");
      }
      const projectRate = { version: line.projectRate.version + 1, overridePaise: body.baseRatePaise };
      projectRates.set(line.sourceLineItemKey, projectRate);
      const response: SavedBasketBaseRate = { projectId: current.projectId, mainBasketId: current.id,
        estimateSource: current.estimateSource, sourceLineItemKey: line.sourceLineItemKey, projectRate };
      savedRateRequests.set(body.idempotencyKey, { signature, response });
      log(method, path, 200);
      return Response.json({ data: response });
    }
    if (pmEstimates && method !== "GET" && path.includes("/pm/vendor-suggestions")) {
      if (scenario.state === "mutation-error") { log(method, path, 409); return failure(409, "SYNTHETIC_CONFLICT", "Synthetic QA: this suggestion changed. Refresh and review your note."); }
      const data = pmEstimates.mutate(method, path, await jsonBody(input, init));
      if (data !== undefined) {
        log(method, path, data instanceof Response ? data.status : 200);
        return data instanceof Response ? data : Response.json({ data });
      }
    }
    if (overviewDefaults && scenario.state === "populated" && method === "PUT" && path === overviewPath) {
      if (scenario.role !== "super_admin") { log(method, path, 403); return failure(403, "FORBIDDEN", "Configuration access is required."); }
      const body = await jsonBody(input, init) as KnowledgeSectionUpdate<KnowledgeJsonObject>;
      if (body.expectedVersion !== overviewSection.version || body.expectedAggregateVersion !== overviewAggregateVersion) {
        log(method, path, 409); return failure(409, "VERSION_CONFLICT", "Refresh the Overview before saving.");
      }
      if (typeof body.payload?.showByDefault !== "boolean") { log(method, path, 422); return failure(422, "VALIDATION_ERROR", "Choose Yes or No."); }
      overviewSection = { ...overviewSection, payload: structuredClone(body.payload), version: overviewSection.version + 1 };
      overviewAggregateVersion += 1;
      log(method, path, 200); return Response.json({ data: { ...overviewSection, aggregateVersion: overviewAggregateVersion } });
    }
    if (method !== "GET") { log(method, path, 422); return failure(422, "SYNTHETIC_MUTATION_FAILURE", "Synthetic QA: the change was not saved. Your values remain available to review."); }
    if (path === "/auth/me") { log(method, path, 200); return Response.json({ data: { id: scenario.role === "designer" ? "user-designer-ananya" : `${scenario.role}-1`, name: "Synthetic workspace reviewer", email: "reviewer@lisno.example", role: scenario.role } }); }
    if (path === "/auth/authorization") {
      const base = authorizationFor(scenario.role);
      const executionScenario = scenario.role === "procurement" && /^(\/execution(?:\?|$)|\/projects\/[^/]+\/execution(?:\?|$))/.test(scenario.route);
      const permissions = scenario.state === "denied" ? ["identity.self.read", "identity.authorization.read"] as const : [...new Set([...base.permissions, ...(extraPermissions[scenario.role] ?? []), ...(executionScenario ? ["execution.tracker.read" as const] : []), ...((recommendationChatReady || messages) && scenario.role !== "program_manager" ? ["chat.read" as const] : [])])];
      log(method, path, 200); return Response.json({ data: authorizationFor(scenario.role, permissions) });
    }
    if (recommendationChatReady && ["/projects/project-1/chat/events", "/notifications/events"].includes(path) ||
      ["site_manager", "vendor", "procurement"].includes(scenario.role) && ["/execution/events", "/notifications/events"].includes(path)) {
      const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined);
      let cancel = () => {};
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          let closed = false;
          const stop = () => {
            if (closed) return;
            closed = true;
            signal?.removeEventListener("abort", stop);
            chatStreamStops.delete(stop);
            controller.close();
          };
          cancel = () => { closed = true; signal?.removeEventListener("abort", stop); chatStreamStops.delete(stop); };
          chatStreamStops.add(stop);
          if (signal?.aborted) { stop(); return; }
          signal?.addEventListener("abort", stop, { once: true });
          controller.enqueue(new TextEncoder().encode('event: state\ndata: {"status":"live"}\n\n'));
          if (path === "/execution/events") controller.enqueue(new TextEncoder().encode('event: execution\ndata: {"revision":"synthetic-execution-1"}\n\n'));
        },
        cancel() { cancel(); }
      });
      log(method, path, 200);
      return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" } });
    }
    if (scenarioParams.get("qaPMRecommendations") === "ready" && path === "/projects/project-one/design-requirements") {
      log(method, path, 200); return Response.json({ data: { version: 0, sourceToken: "synthetic-recommendation-scope", entries: [], blockers: [], canReadInternal: true } });
    }
    const recommendationPath = path.match(/^\/procurement\/projects\/([^/]+)\/baskets\/([^/]+)\/vendor-suggestions$/u);
    if (recommendationPath && scenario.role === "procurement") {
      log(method, path, 200);
      const basket = enterpriseDataFor(path.slice(0, -"/vendor-suggestions".length), url.searchParams, scenario, projectRates);
      return Response.json({ data: scenarioParams.get("qaPMRecommendations") === "ready" && basket
        ? enterpriseBasketRecommendations(basket as Parameters<typeof enterpriseBasketRecommendations>[0], url.searchParams)
        : { items: [], total: 0, limit: Number(url.searchParams.get("limit") ?? 20), offset: Number(url.searchParams.get("offset") ?? 0), mainLines: [] } });
    }
    const basketNotifications = path === "/admin/ai-estimator-knowledge/basket-request-notifications"
      ? scenario.role === "super_admin"
        ? { items: [], unreadCount: 0, pagination: { limit: 20, offset: Number(url.searchParams.get("offset") ?? 0), total: 0, hasMore: false } }
        : failure(403, "FORBIDDEN", "Super Admin access is required.")
      : undefined;
    const overviewData = overviewDefaults ? path === overviewPath ? overviewSection
      : path === "/admin/ai-estimator-knowledge/main-lines/line-1" ? { ...knowledge.item, version: overviewAggregateVersion } : undefined : undefined;
    const materialSelectionPath = method === "GET" ? path.match(/^\/projects\/([^/]+)\/material-selections$/u) : null;
    const materialSelections = materialSelectionPath ? { projectId: decodeURIComponent(materialSelectionPath[1]!), kickoffAvailable: false,
      readOnly: false, canPrepare: false, pendingCount: 0, issues: [], items: [] } : undefined;
    let estimateReviews;
    if (method === "GET" && scenario.role === "estimator_sales" && path.startsWith("/estimate-item-reviews/estimates/")) {
      const draftPath = "/leads/lead-1/estimate";
      const draft = (componentAmounts?.read(draftPath) ?? estimateModes?.read(draftPath, url.searchParams)
        ?? enterpriseDataFor(draftPath, url.searchParams, scenario, projectRates)) as EstimateDraft | null;
      if (draft && path === "/estimate-item-reviews/estimates/" + draft.id) {
        estimateReviews = { items: [], total: 0, estimateVersion: draft.version ?? 0 };
      }
    }
    const data = keyCollection.workflow(path, estimateReviews ?? materialSelections ?? (path === "/designer/key-collection-reminders" ? keyCollection.inbox(url.searchParams) : undefined) ?? (path === "/designer/assignment-requests" ? designerInbox.read(url.searchParams) : undefined) ?? designerAssignments?.read(path, url.searchParams) ?? overviewData ?? componentAmounts?.read(path) ?? basketNotifications ?? readProjectManager(path, url.searchParams) ?? readRecommendationChat(path) ?? estimateModes?.read(path, url.searchParams) ?? enterpriseDataFor(path, url.searchParams, scenario, projectRates));
    if (data === undefined) { log(method, path, 501, true); return failure(501, "UNEXPECTED_QA_REQUEST", `No synthetic response registered for ${path}.`); }
    if (scenario.state === "loading") { log(method, path, 0); return new Promise<Response>((_resolve, reject) => { const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined); if (signal?.aborted) reject(new DOMException("Aborted", "AbortError")); signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true }); }); }
    if (scenario.state === "error") { log(method, path, 503); return failure(503, "SYNTHETIC_UNAVAILABLE", "Synthetic QA: this information could not be loaded."); }
    log(method, path, data instanceof Response ? data.status : 200);
    return data instanceof Response ? data : Response.json({ data });
  };
  const xhrRequests = new WeakMap<XMLHttpRequest, { method: string; path: string }>();
  XMLHttpRequest.prototype.open = function(method: string, url: string | URL) { xhrRequests.set(this, { method, path: new URL(String(url), location.origin).pathname }); };
  XMLHttpRequest.prototype.setRequestHeader = function() {};
  XMLHttpRequest.prototype.send = function() { const request = xhrRequests.get(this) ?? { method: "UNKNOWN", path: "unknown-upload" }; log(request.method, request.path, 0); queueMicrotask(() => this.dispatchEvent(new ProgressEvent("error"))); };
  XMLHttpRequest.prototype.abort = function() { this.dispatchEvent(new ProgressEvent("abort")); };
  return { requests, restore: () => { messages?.dispose(); window.removeEventListener("enterprise-qa-designer-inbox", updateDesignerInbox); window.removeEventListener("enterprise-qa-designer-accept", acceptDesignerRequest); window.removeEventListener("enterprise-qa-component-preview", componentPreviewState); window.removeEventListener("enterprise-qa-project-manager", updateProjectManagerState); window.removeEventListener("enterprise-qa-pm-vendor-links", updatePMVendorLinks); for (const stop of chatStreamStops) stop(); window.removeEventListener("enterprise-qa-estimate-mode-rates", updateEstimateConfiguration); window.fetch = originals.fetch; tokenStorage.get = originals.get; tokenStorage.set = originals.set; tokenStorage.clear = originals.clear; XMLHttpRequest.prototype.open = originals.open; XMLHttpRequest.prototype.send = originals.send; XMLHttpRequest.prototype.setRequestHeader = originals.setRequestHeader; XMLHttpRequest.prototype.abort = originals.abort; alert.remove(); } };
}
