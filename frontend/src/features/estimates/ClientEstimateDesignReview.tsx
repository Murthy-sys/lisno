import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { EstimatePlanPage } from "../../api/types";
import { useAuth } from "../../auth/AuthProvider";
import { Button } from "../../components/ui/Button";
import { estimateBuilderSections } from "../leads/estimateBuilderCatalogue";
import { projectWorkflowKeys } from "../workflow/projectWorkflowApi";
import { estimateWorkflowKeys, type EstimateQueueItem } from "./estimateWorkflowApi";
import { clientEstimateWorkflowVersion } from "./clientEstimateWorkflow";
import { currentQuotationIsApproved } from "./quotationApproval";
import {
  estimateDesignKeys,
  getClientEstimateDrawings,
  getClientPlanWorkspace,
  previewClientPlanTargets,
  saveClientPlanDraft,
  submitClientPlanChangeRequest,
  updateClientPlanChangeRequest
} from "../leads/estimateDesignApi";
import {
  ClientEstimateDrawings,
  projectDrawingAnnotationsToPage,
  projectDrawingCommentsToPage
} from "./ClientEstimateDrawings";
import { clientKeys } from "../client/clientApi";
import { clientRenderReviewKey, clientRenderReviewScope, getClientRenderReview } from "../leads/renderPdfApi";
import { ClientRenderPdfReview } from "./ClientRenderPdfReview";
import { ClientFullPlanNav } from "./ClientFullPlanNav";
import { ClientPlanPageReview } from "./ClientPlanPageReview";
import "./clientPublishedEstimate.css";

// Match the legacy room aliases used by the drawing assignment service.
function normalizeLegacyRoomTerm(value: string) {
  return value.normalize("NFKC").toLocaleLowerCase("en")
    .replace(/[\p{P}\p{S}]+/gu, " ")
    .replace(/\b(?:drawing|elevation|layout|plan|detail)\b/gu, " ")
    .replace(/\s+/g, " ").trim();
}

function legacyRoomTerms(label: string, aliases: unknown) {
  const normalized = normalizeLegacyRoomTerm(label);
  const terms = [normalized, ...(Array.isArray(aliases) ? aliases.flatMap((alias) =>
    typeof alias === "string" ? [normalizeLegacyRoomTerm(alias)] : []
  ) : [])];
  const numberedBedroom = /^bed(?:room)?\s+(\d+)$/u.exec(normalized);
  if (numberedBedroom) terms.push(`bed ${numberedBedroom[1]}`, `br ${numberedBedroom[1]}`);
  if (/\bmaster\b.*\bbed(?:room)?\b/u.test(normalized)) terms.push("mbr");
  if (/\bparents?\b.*\bbed(?:room)?\b/u.test(normalized)) terms.push("pbr");
  if (/\bkids?\b.*\bbed(?:room)?\b/u.test(normalized)) terms.push("kbr");
  return terms.filter(Boolean);
}

function canReviewDesign(estimate: EstimateQueueItem) {
  if (clientEstimateWorkflowVersion(estimate) === 3) {
    return (estimate.designPlanVersion ?? 0) > 0 && currentQuotationIsApproved(estimate) &&
      ["ready_for_client", "changes_requested"].includes(estimate.designPlanStatus ?? "");
  }
  if (estimate.status === "client_approved") {
    return estimate.designPlanStatus === "ready_for_client";
  }
  return estimate.status === "sent_to_client" ||
    estimate.status === "client_changes_requested";
}

type PendingRender = { estimateId: string; designPlanVersion: number; reviewRoundId: string | null };

type ClientEstimateDesignReviewProps = {
  estimate: EstimateQueueItem;
  pendingRender?: PendingRender;
  renderOnly?: boolean;
  previewRequestKey?: string;
};

/** Design review is independent of the working quotation and its commercial decision. */
export function ClientEstimateDesignReview(props: ClientEstimateDesignReviewProps) {
  const { user, reviewSession } = useAuth();
  if (user?.role !== "client") return null;
  return <ClientDesignReviewForEstimate key={`${reviewSession?.id ?? user.id}:${props.estimate.id}`} {...props} actorId={reviewSession?.id ?? user.id} />;
}

function ClientDesignReviewForEstimate({ estimate, pendingRender, actorId, renderOnly, previewRequestKey }: ClientEstimateDesignReviewProps & { actorId: string }) {
  const queryClient = useQueryClient();
  const [pageSelection, setSelectedPlanPage] = useState<EstimatePlanPage>();
  const publishedReview = estimate.reviewSourceIssue ? null : estimate.publishedReview;
  const unchangedDesignRequest = estimate.status === "client_changes_requested" &&
    publishedReview?.status === "pending" && estimate.version === publishedReview.estimateVersion;
  const quotationWorkflow = clientEstimateWorkflowVersion(estimate) === 3;
  const quotationDesignReady = !estimate.reviewSourceIssue && (!quotationWorkflow ||
    (estimate.designPlanVersion ?? 0) > 0 && currentQuotationIsApproved(estimate));
  const showDesignTools = quotationDesignReady && (quotationWorkflow
    ? ["ready_for_client", "changes_requested", "approved"].includes(estimate.designPlanStatus ?? "")
    : estimate.status === "sent_to_client" || estimate.status === "client_approved" || unchangedDesignRequest);
  const drawingWorkspace = useQuery({
    queryKey: estimateDesignKeys.clientWorkspace(estimate.id),
    queryFn: () => getClientEstimateDrawings(estimate.id),
    enabled: showDesignTools && !renderOnly
  });
  const planWorkspace = useQuery({
    queryKey: estimateDesignKeys.clientPlanWorkspace(estimate.id),
    queryFn: () => getClientPlanWorkspace(estimate.id),
    enabled: showDesignTools && !renderOnly
  });
  const designPlanVersion = estimate.designPlanVersion ?? 0;
  const renderWorkspace = useQuery({
    queryKey: clientRenderReviewKey(estimate.id, actorId, designPlanVersion),
    queryFn: () => getClientRenderReview(estimate.id),
    enabled: showDesignTools && designPlanVersion > 0 && (renderOnly || Boolean(pendingRender) || estimate.status === "client_approved"),
    retry: false
  });
  const renderMatchesTask = !pendingRender || (pendingRender.estimateId === estimate.id &&
    pendingRender.designPlanVersion === designPlanVersion && pendingRender.reviewRoundId === renderWorkspace.data?.roundId);
  const currentRender = renderMatchesTask && renderWorkspace.data?.designPlanVersion === designPlanVersion ? renderWorkspace.data : null;
  const missingPendingRender = Boolean((pendingRender || renderOnly) && renderWorkspace.isSuccess && renderWorkspace.data === null);
  const renderLookupProblem = renderWorkspace.isError || Boolean(renderWorkspace.data && !currentRender) || missingPendingRender;
  const renderSourceAvailable = !renderWorkspace.isEnabled || (renderWorkspace.data === null && !pendingRender) || Boolean(currentRender);
  const drawingData = drawingWorkspace.isError || !renderSourceAvailable ? undefined : drawingWorkspace.data;
  const planData = planWorkspace.isError || !renderSourceAvailable ? undefined : planWorkspace.data;
  const renderUploadIds = new Set(currentRender?.renderUploadIds);
  for (const upload of [...(drawingData?.uploads ?? []), ...(planData?.uploads ?? [])]) {
    if (upload.layoutType === "renders") renderUploadIds.add(upload.id);
  }
  const renderDrawingIds = new Set(currentRender?.renderDrawingIds);
  const renderRevisionIds = new Set(currentRender?.renderRevisionIds);
  const renderPageIds = new Set(drawingData?.pages.filter(page => renderUploadIds.has(page.uploadId)).map(page => page.id));
  const isRenderRevision = (revision: NonNullable<typeof drawingData>["revisions"][number]) =>
    renderRevisionIds.has(revision.id) || renderPageIds.has(revision.sourcePageId) || renderUploadIds.has(revision.replacementUploadId ?? "");
  const latestRevisions = new Map<string, NonNullable<typeof drawingData>["revisions"][number]>();
  for (const revision of drawingData?.revisions ?? []) {
    if (revision.revisionNumber > (latestRevisions.get(revision.drawingId)?.revisionNumber ?? 0)) latestRevisions.set(revision.drawingId, revision);
  }
  for (const revision of latestRevisions.values()) if (isRenderRevision(revision)) renderDrawingIds.add(revision.drawingId);
  const drawings = drawingData && {
    ...drawingData,
    uploads: drawingData.uploads.filter(upload => !renderUploadIds.has(upload.id)),
    pages: drawingData.pages.filter(page => !renderUploadIds.has(page.uploadId)),
    drawings: drawingData.drawings.filter(drawing => !renderUploadIds.has(drawing.uploadId) && !renderDrawingIds.has(drawing.id)),
    revisions: drawingData.revisions.filter(revision => !isRenderRevision(revision) && !renderDrawingIds.has(revision.drawingId))
  };
  const isLayoutPage = (page: EstimatePlanPage) => !renderUploadIds.has(page.uploadId) &&
    !renderRevisionIds.has(page.currentRevisionId) && page.document?.layoutType !== "renders";
  const layoutPages = planData?.pages.filter(isLayoutPage) ?? [];
  const layoutPageIds = new Set(layoutPages.map(page => page.id));
  const plans = planData && {
    ...planData,
    pages: layoutPages,
    uploads: planData.uploads.filter(upload => !renderUploadIds.has(upload.id)).map(upload => ({
      ...upload, pages: upload.pages.filter(page => layoutPageIds.has(page.id))
    })).filter(upload => upload.pages.length > 0),
    openRequests: planData.openRequests.filter(request => layoutPageIds.has(request.sourcePageId))
  };
  const selectedPlanPage = pageSelection && plans?.pages.find(page => page.id === pageSelection.id && page.reviewRoundId === pageSelection.reviewRoundId);
  const currentReviewLoaded = !renderWorkspace.isEnabled || renderWorkspace.isSuccess && !renderWorkspace.isFetching &&
    ((renderWorkspace.data === null && !pendingRender) || Boolean(currentRender));
  const canReviewDrawings = currentReviewLoaded && (!currentRender || currentRender.layoutReviewPending === true) &&
    canReviewDesign(estimate) && !drawingWorkspace.isFetching && !drawingWorkspace.isError;
  const canReviewPlans = canReviewDrawings && !planWorkspace.isFetching && !planWorkspace.isError;
  const drawingScope = publishedReview?.status === "approved"
    ? publishedReview.snapshot
    : estimate.preApprovedReview?.snapshot ?? publishedReview?.snapshot ?? estimate;
  const roomOptions = (drawingScope.rooms ?? estimate.rooms).flatMap((room) => {
    const id = typeof room.id === "string" ? room.id.trim() : "";
    const label = typeof room.label === "string" ? room.label.trim() : "";
    return id && label ? [{ id, label, legacyTerms: legacyRoomTerms(label, room.aliases) }] : [];
  });
  const scopeOptions = (drawingScope.scopes ?? estimate.scopes).map((id) => ({
    id,
    label: estimateBuilderSections.find((section) => section.id === id)?.label ?? id
  }));
  const estimateItems = drawingScope.lineItems.flatMap((line) => {
    if (!line.included || ("clientVisible" in line && line.clientVisible === false)) return [];
    const roomId = "roomId" in line ? line.roomId : undefined;
    const legacyRoomName = normalizeLegacyRoomTerm(line.roomName);
    const matchingRooms = roomOptions.filter((room) =>
      roomId || line.source === "configuration" ? room.id === roomId : room.legacyTerms.includes(legacyRoomName)
    );
    if (matchingRooms.length !== 1) return [];
    const scopeId = line.source === "configuration"
      ? line.mainBasketId
      : estimateBuilderSections.find((section) => section.rows.some((item) => item.id === line.catalogueId))?.id;
    if (!scopeId) return [];
    if (line.source === "configuration" && line.mainBasketName && !scopeOptions.some((option) => option.id === scopeId)) {
      scopeOptions.push({ id: scopeId, label: line.mainBasketName });
    }
    return [{ roomId: matchingRooms[0]!.id, scopeSectionId: scopeId, catalogueId: line.catalogueId }];
  });
  if (!showDesignTools) return pendingRender || renderOnly ? <p role="status">
    {estimate.reviewSourceIssue ? "The approved quotation could not be verified for this render review."
      : quotationWorkflow && !currentQuotationIsApproved(estimate) ? "The current quotation needs approval before this render can be reviewed."
        : "This design version is not available for render review yet."}
  </p> : null;
  return <>
    {renderWorkspace.isEnabled && renderWorkspace.isPending ? <p role="status">Checking render review…</p> : null}
    {(pendingRender || renderOnly) && !renderWorkspace.isEnabled ? <p role="status">The current design is not available for render approval yet.</p> : null}
    {currentRender ? <ClientRenderPdfReview key={currentRender.roundId} estimateId={estimate.id} review={currentRender}
      canDecide={renderWorkspace.isSuccess && !renderWorkspace.isFetching && estimate.designPlanStatus === "ready_for_client"}
      previewRequestKey={renderWorkspace.isSuccess && !renderWorkspace.isFetching && estimate.designPlanStatus === "ready_for_client" && currentRender.status === "pending" ? previewRequestKey : undefined}
      layoutReviewHref={renderOnly ? "#design-review" : undefined} /> : null}
    {renderLookupProblem ? <div role="alert"><p>{missingPendingRender
      ? "The project has a pending render review, but its PDF review is unavailable. Retry, or ask your Designer to check the render submission."
      : "Render review could not be loaded for the current design version."}</p>
      <Button variant="secondary" disabled={renderWorkspace.isFetching} onClick={() => void renderWorkspace.refetch()}>Retry render review</Button>
    </div> : null}
    {renderOnly && !currentRender ? <Link to="#design-review">Review 2D and 3D layouts</Link> : null}
    {!renderOnly ? <><div className={`client-estimate-workspace${showDesignTools && plans?.pages.length ? "" : " client-estimate-workspace--single"}`}>
      <div className="client-estimate-workspace__main">
        {showDesignTools && (drawingWorkspace.isPending || drawingWorkspace.isError || planWorkspace.isPending || planWorkspace.isError || drawings?.drawings.length || plans?.pages.length) ? <section className="client-estimate-design-review" aria-label="Design review">
          <div className="client-estimate-design-review__heading"><p className="eyebrow">Design review</p><h3>Drawings and plans</h3><p>Review design drawings separately from your estimate decision.</p></div>
        {planWorkspace.isPending ? <p role="status">Loading full design pages…</p> : null}
        {planWorkspace.isError ? <div role="status"><p>Full design pages could not be loaded.</p><Button variant="secondary" disabled={planWorkspace.isFetching} onClick={() => void planWorkspace.refetch()}>Retry design pages</Button></div> : null}
        {drawingWorkspace.isError ? <Button variant="secondary" disabled={drawingWorkspace.isFetching} onClick={() => void drawingWorkspace.refetch()}>Retry drawings</Button> : null}
        <ClientEstimateDrawings
          estimateId={estimate.id}
          rooms={roomOptions}
          scopes={scopeOptions}
          estimateItems={estimateItems}
          workspace={drawings}
          isPending={drawingWorkspace.isPending}
          isError={drawingWorkspace.isError}
          canReview={canReviewDrawings}
          showReadiness={!currentRender}
          planWorkspace={plans}
        />
        </section> : null}
      </div>
      {showDesignTools && plans?.pages.length ? (
        <aside className="client-estimate-workspace__rail" aria-label="Design tools">
          <ClientFullPlanNav
            workspace={plans}
            selectedPageId={selectedPlanPage?.id}
            onSelectPage={setSelectedPlanPage}
          />
        </aside>
      ) : null}
    </div>
    {showDesignTools && selectedPlanPage && plans && !drawingWorkspace.isError ? (
      <ClientPlanPageReview
        key={`${selectedPlanPage.id}:${selectedPlanPage.reviewRoundId ?? "estimate"}`}
        page={selectedPlanPage}
        editableRequest={plans?.openRequests.filter((request) => request.sourcePageId === selectedPlanPage.id).at(-1)}
        sharedAnnotations={drawings && plans
          ? projectDrawingAnnotationsToPage(
              selectedPlanPage,
              drawings,
              plans,
              plans.openRequests.filter((request) => request.sourcePageId === selectedPlanPage.id).at(-1)?.id
            )
          : []}
        sharedComments={drawings && plans
          ? projectDrawingCommentsToPage(selectedPlanPage, drawings, plans)
          : []}
        pages={plans?.uploads.find((upload) => upload.id === selectedPlanPage.uploadId)?.pages ?? [selectedPlanPage]}
        onSelectPage={setSelectedPlanPage}
        canReview={canReviewPlans}
        onClose={() => setSelectedPlanPage(undefined)}
        saveDraft={async (annotations) => {
          await saveClientPlanDraft(selectedPlanPage.id, selectedPlanPage.annotationDraft?.version ?? 0, annotations, selectedPlanPage.reviewRoundId);
          await queryClient.invalidateQueries({ queryKey: estimateDesignKeys.clientPlanWorkspace(estimate.id) });
        }}
        previewTargets={(annotations) => previewClientPlanTargets(selectedPlanPage.id, annotations, selectedPlanPage.reviewRoundId)}
        submitRequest={async (input) => {
          await submitClientPlanChangeRequest(selectedPlanPage.id, { ...input, reviewRoundId: selectedPlanPage.reviewRoundId ?? undefined });
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: estimateDesignKeys.clientPlanWorkspace(estimate.id) }),
            queryClient.invalidateQueries({ queryKey: estimateDesignKeys.clientWorkspace(estimate.id) }),
            queryClient.invalidateQueries({ queryKey: clientRenderReviewScope(estimate.id) }),
            queryClient.invalidateQueries({ queryKey: estimateWorkflowKeys.client }),
            queryClient.invalidateQueries({ queryKey: projectWorkflowKeys.all }),
            queryClient.invalidateQueries({ queryKey: clientKeys.projects })
          ]);
        }}
        updateRequest={async ({ requestId, version, summary, annotations }) => {
          await updateClientPlanChangeRequest(requestId, { version, summary, annotations });
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: estimateDesignKeys.clientPlanWorkspace(estimate.id) }),
            queryClient.invalidateQueries({ queryKey: estimateDesignKeys.clientWorkspace(estimate.id) }),
            queryClient.invalidateQueries({ queryKey: clientRenderReviewScope(estimate.id) }),
            queryClient.invalidateQueries({ queryKey: estimateWorkflowKeys.client }),
            queryClient.invalidateQueries({ queryKey: projectWorkflowKeys.all }),
            queryClient.invalidateQueries({ queryKey: clientKeys.projects })
          ]);
        }}
      />
    ) : null}</> : null}
  </>;
}
