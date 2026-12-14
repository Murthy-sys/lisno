import { DesignSignoffNotice } from "../workflow/DesignSignoffSection";
import { useProjectDesignSignoff } from "../workflow/useProjectDesignSignoff";
import { ProjectId } from "../../components/projects/ProjectId";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";

import { estimateTotalsReconcile } from "../../../../shared/estimation/estimateTotalRounding";
import { ApiError, apiClient } from "../../api/client";
import type { FinanceLedgerEntry, ProjectFinanceBucket } from "../../api/types";
import { useAuth } from "../../auth/AuthProvider";
import { hasFrontendPermission } from "../../auth/authorization";
import { Button } from "../../components/ui/Button";
import { ContextPanel } from "../../components/ui/ContextPanel";
import { Dialog } from "../../components/ui/Dialog";
import { Field, Input, Select, Textarea } from "../../components/ui/Field";
import { InlineMessage } from "../../components/ui/InlineMessage";
import { PageState } from "../../components/ui/PageState";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { Surface } from "../../components/ui/Surface";
import { dashboardKeys } from "../admin/dashboard/superAdminDashboardApi";
import { adminProjectKeys } from "../admin/adminProjectsApi";
import { SupportingDocumentActions } from "../procurement/SupportingDocumentActions";
import { projectStatusKeys } from "../project-status/projectStatusApi";
import { formatBps, formatPaise, formatPercentage } from "./financeFormat";
import { ProjectFinanceChart } from "./ProjectFinanceChart";
import { ProjectBudgetCostBreakdown, ProjectBudgetOverview } from "./ProjectBudgetOverview";
import { readProjectCommitmentBudget } from "./projectCommitmentBudget";
import {
  getFinanceSupportingDocument,
  getProjectFinanceBucket,
  getProjectFinanceEntries,
  postProjectFinanceEntry,
  projectFinanceKeys
} from "./projectFinanceApi";
import "./financePanels.css";

/* Re-exported so the procurement views keep one money formatter. */
export { formatBps, formatPaise } from "./financeFormat";

const date = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeZone: "UTC"
});

export function ProjectFinancePanel({
  projectId,
  enabled = true,
  title = "Finance bucket",
  expectedSource,
  presentation = "standard",
  budgetContent
}: {
  projectId: string;
  enabled?: boolean;
  title?: string;
  expectedSource?: ProjectFinanceExpectedSource | null;
  presentation?: "standard" | "project-budget";
  budgetContent?: { documents?: ReactNode; workflow?: ReactNode; overview?: ReactNode | ((openWorkflow: () => void) => ReactNode) };
}) {
  const auth = useAuth();
  const [budgetSection, setBudgetSection] = useState<"Overview" | "Transactions" | "Cost Breakdown" | "Overheads" | "Workflow" | "Documents">("Overview");
  useEffect(() => setBudgetSection("Overview"), [projectId]);
  const isBudgetPresentation = presentation === "project-budget";
  const showLedger = !isBudgetPresentation || budgetSection === "Transactions" || budgetSection === "Overheads";
  const overheadsOnly = isBudgetPresentation && budgetSection === "Overheads";
  const canCreate = hasFrontendPermission(auth.authorization, "finance.entry.create");
  const canReadDocuments = hasFrontendPermission(auth.authorization, "finance.entry.read");
  const canDecideCompletion = auth.user?.role === "super_admin" &&
    hasFrontendPermission(auth.authorization, "procurement.project_completion.decide");
  const [completedProjectId, setCompletedProjectId] = useState<string | null>(null);
  const queryEnabled = enabled && expectedSource !== null;
  const bucket = useQuery({
    queryKey: projectFinanceKeys.bucket(projectId),
    queryFn: () => getProjectFinanceBucket(projectId),
    enabled: queryEnabled
  });
  const entries = useInfiniteQuery({
    queryKey: projectFinanceKeys.entries(projectId),
    queryFn: ({ pageParam }) => getProjectFinanceEntries(projectId, pageParam),
    initialPageParam: 0,
    getNextPageParam: (lastPage) => lastPage.pagination.hasMore
      ? lastPage.pagination.offset + lastPage.pagination.limit
      : undefined,
    enabled: queryEnabled
  });
  const entryPages = entries.data?.pages ?? [];
  const entryItems = uniqueFinanceEntries(
    entryPages.flatMap((page) => page.items)
  );
  const entryTotal = entryPages[0]?.pagination.total ?? entryItems.length;
  const integrityError = bucket.data && expectedSource !== null
    ? projectFinanceIntegrityError(bucket.data, projectId, expectedSource)
    : null;
  const trustedBucket = bucket.data && integrityError === null
    ? bucket.data
    : null;
  const commitment = isBudgetPresentation && trustedBucket ? readProjectCommitmentBudget(trustedBucket) : null;
  const overBudget = isBudgetPresentation ? commitment?.ready && commitment.budget?.overBudget === true : !trustedBucket?.vendorExpenses?.unresolved && trustedBucket?.overBudget;
  const projectCompleted = Boolean(trustedBucket && (trustedBucket.projectStatus === "completed" || completedProjectId === projectId));
  const ledgerIntegrityError = trustedBucket && entries.data
    ? projectFinanceLedgerIntegrityError(
        entryItems,
        projectId,
        trustedBucket.id
      )
    : null;
  const canRecordCost = Boolean(canCreate && trustedBucket?.status === "open" && trustedBucket.projectStatus === "active" &&
    !projectCompleted && !trustedBucket.quotationReplacementPending && entries.data && !ledgerIntegrityError);
  const canCloseProject = Boolean(canDecideCompletion && trustedBucket?.projectStatus === "active" && !projectCompleted);
  const heading = expectedSource
    ? `${expectedSource.projectName} finance`
    : trustedBucket
      ? `${trustedBucket.projectName} finance`
      : title;

  return (
    <Surface
      as="section"
      className={`project-finance-panel${isBudgetPresentation ? " project-finance-panel--budget" : ""}`}
      aria-labelledby={`project-finance-${projectId}`}
    >
      <div className={`section-heading${isBudgetPresentation ? " finance-budget-identity" : ""}`}>
        <div>
          {!isBudgetPresentation ? <p className="eyebrow">Project financial details</p> : null}
          <h2 id={`project-finance-${projectId}`}>{isBudgetPresentation && trustedBucket ? trustedBucket.projectName : heading}</h2>
          {trustedBucket ? <ProjectId projectNumber={trustedBucket.projectNumber} /> : null}
        </div>
        {trustedBucket ? (
          <StatusBadge
            tone={projectCompleted ? "success" : overBudget ? "danger" : trustedBucket.status === "open" ? "success" : "info"}
            label={projectCompleted ? "Completed" : overBudget ? "Over cost budget" : trustedBucket.status.replaceAll("_", " ")}
          />
        ) : null}
      </div>

      {!enabled ? (
        <p>The current approved financial baseline is unavailable until the latest quotation is approved.</p>
      ) : expectedSource === null ? (
        <PageState
          state="error"
          message="The approved Estimate baseline is missing, so this project's financial details cannot be reconciled safely."
        />
      ) : bucket.isPending ? (
        <PageState state="loading" message="Loading project finance…" />
      ) : bucket.isError ? (
        <PageState
          state="error"
          message={financeError(bucket.error)}
          action={{
            label: "Try again",
            onAction: () => void bucket.refetch()
          }}
        />
      ) : integrityError ? (
        <PageState
          state="error"
          message={integrityError}
          action={{
            label: "Refresh financial details",
            onAction: () => void Promise.all([bucket.refetch(), entries.refetch()])
          }}
        />
      ) : trustedBucket ? (
        <>
          {trustedBucket.quotationReplacementPending ? <p role="status">Showing the last Client-approved amounts until the Client approves a revised quotation.</p> : null}
          {isBudgetPresentation ? <>
            <div className="finance-budget-toolbar"><nav className="project-budget-sections" aria-label="Project budget sections">
              {(["Overview", "Transactions", "Cost Breakdown", "Overheads", "Workflow", "Documents"] as const).map((section) => <button key={section} type="button" aria-pressed={budgetSection === section} onClick={() => setBudgetSection(section)}>{section}</button>)}
            </nav><div className="finance-budget-toolbar__actions">
              {canRecordCost || canCloseProject ? <FinanceEntryWorkspace key={`entry-form-${projectId}`} projectId={projectId} projectName={trustedBucket.projectName} projectStatus={trustedBucket.projectStatus} canRecordCost={canRecordCost} canCloseProject={canCloseProject} onCompleted={() => setCompletedProjectId(projectId)} compact /> : null}
              {budgetContent?.documents ? <Button onClick={() => setBudgetSection("Documents")}>Publish PDF</Button> : null}
            </div></div>
            <div hidden={budgetSection !== "Workflow"}>{budgetContent?.workflow ?? <p>Workflow information is unavailable with your current access.</p>}</div>
            <div hidden={budgetSection !== "Documents"}>{budgetContent?.documents ?? <p>No document access is available.</p>}</div>
            {budgetSection === "Overview" ? <ProjectBudgetOverview bucket={trustedBucket} /> : null}
            {budgetSection === "Cost Breakdown" ? <ProjectBudgetCostBreakdown bucket={trustedBucket} /> : null}
            {commitment?.message && !showLedger ? <Button variant="secondary" disabled={bucket.isFetching} onClick={() => void Promise.all([bucket.refetch(), entries.refetch()])}>Refresh financial details</Button> : null}
            {overheadsOnly ? <p className="project-budget-overheads-note">Total overheads: <strong>{formatPaise(trustedBucket.overheadPaise)}</strong>, included in recorded expenses. Entries below are filtered from the loaded ledger; summary totals include the full project history.</p> : null}
          </> : <ProjectFinanceChart bucket={trustedBucket} />}
          {!isBudgetPresentation || ["Overview", "Cost Breakdown", "Transactions"].includes(budgetSection)
            ? <VendorExpenseDetails bucket={trustedBucket} /> : null}
          {isBudgetPresentation && !showLedger && ledgerIntegrityError ? <PageState state="error" message={ledgerIntegrityError} action={{ label: "Refresh ledger", onAction: () => void entries.refetch() }} /> : null}
          {isBudgetPresentation && !showLedger && entries.isError && !entries.data ? <PageState state="error" message="The spending and overhead ledger could not be loaded. The approved financial baseline remains available above." action={{ label: "Retry ledger", onAction: () => void entries.refetch() }} /> : null}
          {isBudgetPresentation && bucket.isFetching ? <p role="status">Refreshing project budget…</p> : null}
          {isBudgetPresentation && showLedger && entries.isRefetchError ? <InlineMessage tone="warning" action={<Button variant="secondary" onClick={() => void entries.refetch()}>Retry ledger refresh</Button>}>The ledger could not be refreshed. Previously loaded entries are shown.</InlineMessage> : null}
          {isBudgetPresentation ? <div hidden={budgetSection !== "Overview"}>
            <div className="finance-budget-contract-row"><details className="ui-expansion-panel project-budget-baseline"><summary className="ui-expansion-trigger">Approved contract, GST and baseline details<small>View approved contract value, GST details and baseline information.</small></summary><FinanceBaselineDetails bucket={trustedBucket} showUndefinedRatio /></details>
            {budgetContent?.documents ? <div className="finance-budget-document-link"><div><h3>Terms &amp; Conditions</h3><p>Review or publish the project agreement.</p></div><Button variant="secondary" onClick={() => setBudgetSection("Documents")}>Upload &amp; Publish PDF</Button></div> : null}</div>
            {typeof budgetContent?.overview === "function" ? budgetContent.overview(() => setBudgetSection("Workflow")) : budgetContent?.overview}
          </div> : <FinanceBaselineDetails bucket={trustedBucket} />}
          {!isBudgetPresentation && (canRecordCost || canCloseProject) ? (
            <FinanceEntryWorkspace key={`entry-form-${projectId}`} projectId={projectId} projectName={trustedBucket.projectName}
              projectStatus={trustedBucket.projectStatus} canRecordCost={canRecordCost} canCloseProject={canCloseProject}
              onCompleted={() => setCompletedProjectId(projectId)} />
          ) : null}
          {showLedger ? entries.isPending ? (
            <PageState state="loading" message="Loading spending and overhead ledger…" />
          ) : entries.isError && !entries.data ? (
            <PageState
              state="error"
              message="The spending and overhead ledger could not be loaded. The approved financial baseline remains available above."
              action={{ label: "Retry ledger", onAction: () => void entries.refetch() }}
            />
          ) : ledgerIntegrityError ? (
            <PageState
              state="error"
              message={ledgerIntegrityError}
              action={{ label: "Refresh ledger", onAction: () => void entries.refetch() }}
            />
          ) : (
            <FinanceEntries
              key={`ledger-${projectId}`}
              projectId={projectId}
              entries={overheadsOnly ? entryItems.filter((entry) => entry.type === "overhead") : entryItems}
              overheadsOnly={overheadsOnly}
              hasVendorExpenses={Boolean(trustedBucket.vendorExpenses)}
              loadedCount={entryItems.length}
              total={entryTotal}
              canReadDocuments={canReadDocuments}
              hasMore={entries.hasNextPage}
              loadingMore={entries.isFetchingNextPage}
              loadMoreError={entries.isFetchNextPageError}
              onLoadMore={() => void entries.fetchNextPage()}
            />
          ) : null}
        </>
      ) : null}
    </Surface>
  );
}

function VendorExpenseDetails({ bucket }: { bucket: ProjectFinanceBucket }) {
  const expenses = bucket.vendorExpenses;
  if (!expenses || expenses.unresolved || !expenses.amountPaise) return null;
  return <details className="ui-expansion-panel finance-vendor-expenses">
    <summary className="ui-expansion-trigger">
      Non-PMC vendor payments · {formatPaise(expenses.amountPaise)}
      <small>Included in procurement expenses</small>
    </summary>
    <p>These payments are counted once. Payments already covered by ledger entries stay in the ledger.</p>
    <ul>
      {expenses.payments?.map(payment => <li key={payment.transactionId}>
        <time dateTime={payment.paidAt}>{date.format(new Date(payment.paidAt))} UTC</time>
        {" · "}<strong>{formatPaise(payment.amountPaise)}</strong>
        {" · "}Order {payment.orderId} · Payment {payment.transactionId}
      </li>)}
    </ul>
  </details>;
}

function FinanceBaselineDetails({ bucket, showUndefinedRatio = false }: { bucket: ProjectFinanceBucket; showUndefinedRatio?: boolean }) {
  return <div className="project-finance-panel__details">
            <dl>
              <div><dt>Client-approved value (incl. GST)</dt><dd>{formatPaise(bucket.approvedContractTotalPaise)}</dd></div>
              {bucket.baselinePhase === "post" && bucket.originalApprovedContractTotalPaise !== undefined ? <div><dt>Original pre-estimate value (incl. GST)</dt><dd>{formatPaise(bucket.originalApprovedContractTotalPaise)}</dd></div> : null}
              <div><dt>GST included (18%)</dt><dd>{formatPaise(bucket.approvedGstPaise)}</dd></div>
              <div><dt>Net approved revenue (excl. GST)</dt><dd>{formatPaise(bucket.approvedSubtotalPaise)}</dd></div>
              <div><dt>Profit margin policy</dt><dd>{formatBps(bucket.targetMarginBps)}</dd></div>
              <div><dt>Recorded cost budget consumed</dt><dd>{bucket.vendorExpenses?.unresolved ? "Unavailable" : showUndefinedRatio && bucket.costBudgetPaise <= 0 ? "Not defined (no usable budget)" : formatPercentage(bucket.recordedCostPaise, bucket.costBudgetPaise)}</dd></div>
              <div><dt>Approved estimate baseline</dt><dd>{bucket.baselinePhase === "post" ? "Final estimate · " : bucket.baselinePhase === "pre" ? "Pre-estimate · " : ""}Version {bucket.estimateVersion}</dd></div>
              <div><dt>Design plan baseline</dt><dd>Version {bucket.designPlanVersion}</dd></div>
              <div><dt>Project deadline</dt><dd>{bucket.deadlineAt ? date.format(new Date(bucket.deadlineAt)) : "Not scheduled"}</dd></div>
              <div><dt>Schedule position</dt><dd>{deadlineLabel(bucket)}</dd></div>
            </dl>
          </div>;
}

export interface ProjectFinanceExpectedSource {
  projectId: string;
  projectName: string;
  estimateId: string;
  estimateVersion?: number;
  approvedSubtotalPaise: number;
  approvedGstPaise: number;
  approvedContractTotalPaise: number;
}

const FINANCE_INTEGRITY_MESSAGE =
  "These financial details do not match this project's approved estimate. Refresh the project before taking financial action.";

function projectFinanceIntegrityError(
  bucket: ProjectFinanceBucket,
  requestedProjectId: string,
  expected?: ProjectFinanceExpectedSource
): string | null {
  const nonNegativeAmounts = [
    bucket.approvedSubtotalPaise,
    bucket.approvedGstPaise,
    bucket.approvedContractTotalPaise,
    bucket.targetProfitPaise,
    bucket.costBudgetPaise,
    bucket.procurementCostPaise,
    bucket.employeePaymentPaise,
    bucket.otherExpensePaise,
    bucket.directSpendPaise,
    bucket.overheadPaise,
    bucket.recordedCostPaise
  ];
  const approvedSubtotalIsSafe = Number.isSafeInteger(bucket.approvedSubtotalPaise) &&
    bucket.approvedSubtotalPaise >= 0;
  const expectedTargetProfitPaise = approvedSubtotalIsSafe
    ? Number((BigInt(bucket.approvedSubtotalPaise) * 2_000n + 5_000n) / 10_000n)
    : null;
  const sourceMismatch = bucket.projectId !== requestedProjectId || (
    expected !== undefined && (
      expected.projectId !== requestedProjectId ||
      bucket.estimateId !== expected.estimateId ||
      (expected.estimateVersion !== undefined &&
        bucket.estimateVersion !== expected.estimateVersion) ||
      bucket.approvedSubtotalPaise !== expected.approvedSubtotalPaise ||
      bucket.approvedGstPaise !== expected.approvedGstPaise ||
      bucket.approvedContractTotalPaise !== expected.approvedContractTotalPaise
    )
  );
  const arithmeticMismatch =
    nonNegativeAmounts.some((value) => !Number.isSafeInteger(value) || value < 0) ||
    bucket.targetMarginBps !== 2_000 ||
    expectedTargetProfitPaise === null ||
    bucket.targetProfitPaise !== expectedTargetProfitPaise ||
    !estimateTotalsReconcile({
      subtotalPaise: bucket.approvedSubtotalPaise,
      gstPaise: bucket.approvedGstPaise,
      totalPaise: bucket.approvedContractTotalPaise,
      roundOffPaise: bucket.approvedRoundOffPaise
    }) ||
    bucket.targetProfitPaise + bucket.costBudgetPaise !==
      bucket.approvedSubtotalPaise ||
    bucket.procurementCostPaise + bucket.employeePaymentPaise +
      bucket.otherExpensePaise !== bucket.directSpendPaise ||
    bucket.directSpendPaise + bucket.overheadPaise !== bucket.recordedCostPaise ||
    bucket.costBudgetPaise - bucket.recordedCostPaise !== bucket.remainingBudgetPaise ||
    bucket.approvedSubtotalPaise - bucket.recordedCostPaise !==
      bucket.currentProfitPaise ||
    bucket.overBudget !== (bucket.remainingBudgetPaise < 0);
  return sourceMismatch || arithmeticMismatch
    ? FINANCE_INTEGRITY_MESSAGE
    : null;
}

function projectFinanceLedgerIntegrityError(
  entries: FinanceLedgerEntry[],
  requestedProjectId: string,
  bucketId: string
): string | null {
  return entries.some(
    (entry) => entry.projectId !== requestedProjectId || entry.bucketId !== bucketId
  )
    ? "The spending ledger contains entries from a different project or financial baseline. Refresh the project before taking financial action."
    : null;
}

function uniqueFinanceEntries(entries: FinanceLedgerEntry[]) {
  const unique = new Map<string, FinanceLedgerEntry>();
  for (const entry of entries) unique.set(entry.id, entry);
  return [...unique.values()];
}

interface CompletionReadiness {
  projectId: string;
  projectStatus: string;
  completionAuthority: string;
  completionAuthorityVersion: number;
  blockers: Array<{ code: string; message: string }>;
  readyForCompletion: boolean;
  completedAt: string | null;
}

interface CompletionDecision { projectId: string; completedAt: string; resultingAuthorityVersion: number }
interface CompletionRequest { expectedAuthorityVersion: number; idempotencyKey: string }
const completionSummaryKey = (projectId: string) => ["admin", "project-completion", projectId] as const;

export function ProjectCompletionControl({ projectId, projectName, projectStatus, onCompleted, triggerLabel = "Close" }: {
  projectId: string; projectName: string; projectStatus: string; onCompleted: () => void; triggerLabel?: string;
}) {
  const client = useQueryClient();
  const openerRef = useRef<HTMLButtonElement>(null);
  const requestRef = useRef<CompletionRequest | null>(null);
  const [open, setOpen] = useState(false);
  const signoff = useProjectDesignSignoff(projectId, open);
  const readiness = useQuery({
    queryKey: completionSummaryKey(projectId),
    queryFn: () => apiClient.get<CompletionReadiness>(`/admin/projects/${encodeURIComponent(projectId)}/completion`, { showGlobalLoader: false }),
    enabled: open,
    refetchOnMount: "always",
    staleTime: 0,
    retry: false
  });
  const completion = useMutation({
    mutationFn: async (request: CompletionRequest) => {
      if (signoff.blocked) throw new Error("Designer signoff is required before completing the project.");
      const result = await apiClient.post<CompletionDecision>(`/admin/projects/${encodeURIComponent(projectId)}/complete`, request, { showGlobalLoader: false });
      if (result.projectId !== projectId) throw new Error("The completion response belongs to another project. Refresh before continuing.");
      return result;
    },
    onSuccess: async () => {
      requestRef.current = null;
      setOpen(false);
      onCompleted();
      await Promise.all([
        client.invalidateQueries({ queryKey: projectFinanceKeys.bucket(projectId) }),
        client.invalidateQueries({ queryKey: projectFinanceKeys.projects }),
        client.invalidateQueries({ queryKey: adminProjectKeys.all }),
        client.invalidateQueries({ queryKey: projectStatusKeys.all }),
        client.invalidateQueries({ queryKey: ["admin", "project-completion-tasks"] }),
        client.invalidateQueries({ queryKey: completionSummaryKey(projectId) }),
        client.invalidateQueries({ queryKey: dashboardKeys.all })
      ]);
    },
    onError: (error) => {
      if (error instanceof ApiError && error.status === 409) {
        requestRef.current = null;
        void readiness.refetch();
      }
    }
  });
  const summary = readiness.isSuccess && !readiness.isFetching ? readiness.data : null;
  const sameActiveProject = Boolean(summary && summary.projectId === projectId && summary.projectStatus === "active" && projectStatus === "active");
  const validAuthority = Boolean(summary && summary.completionAuthority === "vendor_client" &&
    Number.isSafeInteger(summary.completionAuthorityVersion) && summary.completionAuthorityVersion > 0);
  const blockers = Array.isArray(summary?.blockers) ? summary.blockers : null;
  const canConfirm = Boolean(!signoff.blocked && sameActiveProject && validAuthority && blockers?.length === 0 && summary?.readyForCompletion === true &&
    !completion.isPending && !(completion.error instanceof ApiError && [401, 403].includes(completion.error.status)));

  function close() {
    requestRef.current = null;
    completion.reset();
    setOpen(false);
  }

  function confirm() {
    if (!canConfirm || !summary) return;
    if (!requestRef.current || requestRef.current.expectedAuthorityVersion !== summary.completionAuthorityVersion) {
      requestRef.current = { expectedAuthorityVersion: summary.completionAuthorityVersion, idempotencyKey: financeRequestKey() };
    }
    completion.mutate(requestRef.current);
  }

  return <>
    <Button ref={openerRef} className="project-completion-control" onClick={() => { requestRef.current = null; completion.reset(); setOpen(true); }}>{triggerLabel}</Button>
    {open ? <Dialog tone="danger" title={`Close ${projectName}?`} eyebrow="Final project approval" role="alertdialog"
      description="This marks the project completed and records its completion date. No project cost will be added."
      busy={completion.isPending} onClose={close} returnFocusRef={openerRef}>
      <div className="ui-dialog__body">
        <DesignSignoffNotice projectId={projectId} view={signoff.view} />
        {signoff.blocked ? <Button variant="secondary" onClick={() => void signoff.refresh()}>Refresh designer signoff</Button> : null}
        {readiness.isPending || readiness.isFetching ? <p role="status">Checking project completion readiness…</p> :
          readiness.isError ? <InlineMessage tone="error" action={<Button variant="secondary" onClick={() => void readiness.refetch()}>Retry readiness</Button>}>
            {readiness.error instanceof ApiError && readiness.error.code === "PROJECT_COMPLETION_LINEAGE_CONFLICT"
              ? `This project cannot be closed through this workflow. ${readiness.error.message}`
              : readiness.error instanceof ApiError ? readiness.error.message : "Completion readiness could not be loaded."}
          </InlineMessage> : summary?.projectId !== projectId ? <InlineMessage tone="error">Completion details do not match this project. Refresh before continuing.</InlineMessage> :
          summary.projectStatus === "completed" ? <p role="status">Completed</p> :
          !sameActiveProject ? <InlineMessage tone="warning">The project is not active. Refresh its status before closing.</InlineMessage> :
          !validAuthority || !blockers ? <InlineMessage tone="error">Completion authority is unavailable. Refresh the project before continuing.</InlineMessage> :
          blockers.length ? <section aria-label="Completion blockers"><p>Resolve these items before closing the project:</p><ul>{blockers.map((blocker, index) => <li key={`${blocker.code}-${index}`}>{blocker.message}</li>)}</ul></section> :
          !summary.readyForCompletion ? <InlineMessage tone="warning">The project is not ready for completion. Refresh the current review state.</InlineMessage> :
          <p>{signoff.blocked ? "Designer signoff must be verified before closing." : "All completion requirements are satisfied. Closing records the final project decision."}</p>}
        {completion.isError ? <InlineMessage tone="error">{completion.error instanceof ApiError && completion.error.status === 409
          ? "Completion changed before the decision was recorded. Review the refreshed requirements and try again."
          : completion.error instanceof ApiError ? completion.error.message
            : "The completion request may have reached the server. Retry to check the same decision safely."}</InlineMessage> : null}
      </div>
      <div className="finance-panel-actions ui-dialog__actions"><Button variant="secondary" disabled={completion.isPending} onClick={close}>Cancel</Button><Button variant="destructive" busy={completion.isPending} disabled={!canConfirm} onClick={confirm}>Close project</Button></div>
    </Dialog> : null}
  </>;
}

function FinanceEntryWorkspace({ projectId, projectName, projectStatus, canRecordCost, canCloseProject, onCompleted, compact = false }: {
  projectId: string; projectName: string; projectStatus: string; compact?: boolean;
  canRecordCost: boolean; canCloseProject: boolean; onCompleted: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [recorded, setRecorded] = useState(false);
  return (
    <div className={`finance-entry-workspace${compact ? " finance-entry-workspace--compact" : ""}`}>
      {!compact ? <div><h3>{canCloseProject ? "Project actions" : "Project costs"}</h3><p>{canCloseProject ? "Review final completion or record a project cost." : "Record employee payments, other expenses, and ledger overheads."}</p></div> : null}
      <div className="finance-entry-workspace__actions">
        {canRecordCost ? <Button variant={canCloseProject ? "secondary" : "primary"} onClick={() => { setRecorded(false); setOpen(true); }}>Record project cost</Button> : null}
        {canCloseProject ? <ProjectCompletionControl projectId={projectId} projectName={projectName} projectStatus={projectStatus} onCompleted={onCompleted} /> : null}
      </div>
      {recorded ? <p role="status">Project cost recorded.</p> : null}
      {open && canRecordCost ? <FinanceEntryForm projectId={projectId} projectName={projectName} onClose={() => setOpen(false)} onRecorded={() => { setRecorded(true); setOpen(false); }} /> : null}
    </div>
  );
}

function FinanceEntryForm({ projectId, projectName, onClose, onRecorded }: { projectId: string; projectName: string; onClose: () => void; onRecorded: () => void }) {
  const client = useQueryClient();
  const idempotencyKey = useRef(financeRequestKey());
  const [type, setType] = useState<"direct_spend" | "overhead">("direct_spend");
  const [expenseClass, setExpenseClass] = useState<"employee_payment" | "other">("employee_payment");
  const [category, setCategory] = useState("");
  const [amount, setAmount] = useState("");
  const initialDate = useRef(new Date().toISOString().slice(0, 10));
  const [incurredAt, setIncurredAt] = useState(initialDate.current);
  const [description, setDescription] = useState("");
  const [vendor, setVendor] = useState("");
  const [reference, setReference] = useState("");
  const [validation, setValidation] = useState("");
  const mutation = useMutation({
    mutationFn: (input: Parameters<typeof postProjectFinanceEntry>[1]) =>
      postProjectFinanceEntry(projectId, input),
    onSuccess: async () => {
      idempotencyKey.current = financeRequestKey();
      setCategory("");
      setAmount("");
      setDescription("");
      setVendor("");
      setReference("");
      await Promise.all([
        client.invalidateQueries({ queryKey: projectFinanceKeys.bucket(projectId) }),
        client.invalidateQueries({ queryKey: projectFinanceKeys.entries(projectId) }),
        client.invalidateQueries({ queryKey: projectFinanceKeys.projects }),
        client.invalidateQueries({ queryKey: dashboardKeys.all })
      ]);
      onRecorded();
    }
  });
  const updateDraft = (update: () => void) => {
    update();
    idempotencyKey.current = financeRequestKey();
    setValidation("");
    if (!mutation.isPending) mutation.reset();
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (mutation.isPending) return;
    const rupees = Number(amount);
    if (!category.trim() || !description.trim() || !Number.isFinite(rupees) || rupees <= 0) {
      setValidation("Enter a category, description, and positive amount.");
      return;
    }
    const amountPaise = Math.round(rupees * 100);
    if (!Number.isSafeInteger(amountPaise)) {
      setValidation("The amount is too large.");
      return;
    }
    setValidation("");
    const entry = {
      category: category.trim(),
      amountPaise,
      incurredAt: `${incurredAt}T00:00:00.000Z`,
      description: description.trim(),
      ...(vendor.trim() ? { vendor: vendor.trim() } : {}),
      ...(reference.trim() ? { reference: reference.trim() } : {}),
      idempotencyKey: idempotencyKey.current
    };
    mutation.mutate(type === "direct_spend"
      ? { ...entry, type, expenseClass }
      : { ...entry, type });
  };

  return (
    <ContextPanel
      title="Record project cost"
      eyebrow={projectName}
      description="Posted entries remain in the financial ledger."
      width="wide"
      onClose={onClose}
      busy={mutation.isPending}
      dirty={Boolean(category || amount || description || vendor || reference || type !== "direct_spend" || expenseClass !== "employee_payment" || incurredAt !== initialDate.current)}
      footer={({ requestClose }) => <div className="finance-panel-actions"><Button variant="destructive-outline" onClick={requestClose} disabled={mutation.isPending}>Cancel</Button><Button form={`finance-entry-form-${projectId}`} type="submit" busy={mutation.isPending} busyLabel="Recording…">Record cost</Button></div>}
    >
      <form id={`finance-entry-form-${projectId}`} className="finance-entry-form finance-entry-form--panel" onSubmit={submit} noValidate>
        <fieldset className="finance-entry-form__grid" disabled={mutation.isPending}>
          <Field id={`finance-entry-type-${projectId}`} label="Cost type" required>
            {(props) => <Select {...props} value={type} onChange={(event) => updateDraft(() => setType(event.target.value as typeof type))}><option value="direct_spend">Direct spending</option><option value="overhead">Overhead</option></Select>}
          </Field>
          {type === "direct_spend" ? (
            <Field id={`finance-entry-class-${projectId}`} label="Expense class" hint="Used for accurate portfolio reporting." required>
              {(props) => <Select {...props} value={expenseClass} onChange={(event) => updateDraft(() => setExpenseClass(event.target.value as typeof expenseClass))}><option value="employee_payment">Employee payment</option><option value="other">Other project expense</option></Select>}
            </Field>
          ) : null}
          <Field id={`finance-entry-category-${projectId}`} label="Category" required>
            {(props) => <Input {...props} value={category} onChange={(event) => updateDraft(() => setCategory(event.target.value))} />}
          </Field>
          <Field id={`finance-entry-amount-${projectId}`} label="Amount (INR)" required>
            {(props) => <Input {...props} type="number" min="0.01" step="0.01" value={amount} onChange={(event) => updateDraft(() => setAmount(event.target.value))} />}
          </Field>
          <Field id={`finance-entry-date-${projectId}`} label="Incurred date" required>
            {(props) => <Input {...props} type="date" value={incurredAt} onChange={(event) => updateDraft(() => setIncurredAt(event.target.value))} />}
          </Field>
          <Field id={`finance-entry-vendor-${projectId}`} label="Vendor / payee">
            {(props) => <Input {...props} value={vendor} onChange={(event) => updateDraft(() => setVendor(event.target.value))} />}
          </Field>
          <Field id={`finance-entry-reference-${projectId}`} label="Invoice / reference">
            {(props) => <Input {...props} value={reference} onChange={(event) => updateDraft(() => setReference(event.target.value))} />}
          </Field>
          <Field id={`finance-entry-description-${projectId}`} className="finance-entry-form__description" label="Description" required>
            {(props) => <Textarea {...props} rows={3} value={description} onChange={(event) => updateDraft(() => setDescription(event.target.value))} />}
          </Field>
        </fieldset>
        {validation || mutation.isError ? <p role="alert">{validation || financeError(mutation.error)}</p> : null}
      </form>
    </ContextPanel>
  );
}

function FinanceEntries({
  projectId,
  entries,
  total,
  canReadDocuments,
  hasMore,
  loadingMore,
  loadMoreError,
  onLoadMore,
  overheadsOnly = false,
  hasVendorExpenses,
  loadedCount = entries.length
}: {
  projectId: string;
  entries: FinanceLedgerEntry[];
  total: number;
  canReadDocuments: boolean;
  hasMore: boolean;
  loadingMore: boolean;
  loadMoreError: boolean;
  onLoadMore: () => void;
  overheadsOnly?: boolean;
  hasVendorExpenses: boolean;
  loadedCount?: number;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selectedEntry = entries.find((entry) => entry.id === selectedId) ?? null;
  const ledgerTitle = overheadsOnly ? "Overhead ledger" : "Spending and overhead ledger";
  useEffect(() => {
    if (selectedId && !selectedEntry) setSelectedId(null);
  }, [selectedId, selectedEntry]);

  return (
    <section className="finance-entries" aria-labelledby="finance-entries-title">
      <div className="section-heading"><div><h3 id="finance-entries-title">{ledgerTitle}</h3></div><span>{overheadsOnly ? `${entries.length} overhead entries in ${loadedCount} loaded ledger entries` : hasMore ? `${entries.length} of ${total} entries` : `${entries.length} entries`}</span></div>
      {overheadsOnly && hasMore ? <p role="status">Partial history: {loadedCount} of {total} ledger entries loaded. Load more to find additional overheads.</p> : null}
      {entries.length === 0 ? <p className="inline-empty">{overheadsOnly ? hasMore ? "No overheads in the loaded entries." : "No overhead entries have been recorded." : hasVendorExpenses ? "No separate ledger entries have been recorded." : "No project costs have been recorded."}</p> : (
        <>
          <div className="finance-entries__list">
            {entries.map((entry) => (
              <article key={entry.id} className="finance-entry">
                <div><strong>{entry.category}</strong><span>{financeEntryLabel(entry)} · {date.format(new Date(entry.incurredAt))}</span></div>
                <strong>{formatPaise(entry.amountPaise)}</strong>
                <p>{entry.description}</p>
                {entry.vendor || entry.reference ? <small>{[entry.vendor, entry.reference].filter(Boolean).join(" · ")}</small> : null}
                <Button variant="quiet" size="compact" className="finance-entry__detail-action" aria-label={`View entry for ${entry.category}`} onClick={() => setSelectedId(entry.id)}>
                  View entry
                </Button>
              </article>
            ))}
          </div>
        </>
      )}
      {entries.length > 0 || overheadsOnly ? <>
          {loadingMore ? <p role="status">Loading more ledger entries…</p> : null}
          {loadMoreError ? (
            <div>
              <p role="alert">More ledger entries could not be loaded.</p>
              <Button variant="secondary" onClick={onLoadMore}>Retry loading more entries</Button>
            </div>
          ) : hasMore ? (
            <Button
              variant="secondary"
              busy={loadingMore}
              busyLabel="Loading more entries…"
              onClick={onLoadMore}
            >
              Load more ledger entries
            </Button>
          ) : (
            <p role="status">All available ledger entries loaded.</p>
          )}
      </> : null}
      {selectedEntry ? <ContextPanel
        key={`${projectId}:${selectedEntry.id}`}
        title={selectedEntry.category}
        eyebrow={ledgerTitle}
        description={`${financeEntryLabel(selectedEntry)} · ${date.format(new Date(selectedEntry.incurredAt))}`}
        onClose={() => setSelectedId(null)}
        metadata={<StatusBadge tone={selectedEntry.status === "posted" ? "success" : "neutral"} label={selectedEntry.status} />}
      >
        <FinanceEntryDetail entry={selectedEntry} projectId={projectId} canReadDocuments={canReadDocuments} />
      </ContextPanel> : null}
    </section>
  );
}

function FinanceEntryDetail({ entry, projectId, canReadDocuments }: { entry: FinanceLedgerEntry; projectId: string; canReadDocuments: boolean }) {
  return <div className="finance-entry-detail">
    <dl className="finance-entry-detail__facts">
      <div><dt>Recorded amount</dt><dd>{formatPaise(entry.amountPaise)}</dd></div>
      <div><dt>Incurred date</dt><dd>{date.format(new Date(entry.incurredAt))}</dd></div>
      {entry.vendor ? <div><dt>Vendor / payee</dt><dd>{entry.vendor}</dd></div> : null}
      {entry.reference ? <div><dt>Invoice / reference</dt><dd>{entry.reference}</dd></div> : null}
      <div><dt>Recorded on</dt><dd>{date.format(new Date(entry.createdAt))}</dd></div>
    </dl>
    <p>{entry.description}</p>
    {/*
      Lineage identifiers stay in the payload for reconciliation;
      only the approved names the server resolves are shown here.
    */}
    {entry.sourceSectionId || entry.sourceLineItemKey ? (
      <dl className="finance-entry__lineage" aria-label="Approved Estimate source">
        {entry.sourceSectionLabel ? <div><dt>Estimate section</dt><dd>{entry.sourceSectionLabel}</dd></div> : null}
        {entry.sourceLineItemKey ? (
          <div>
            <dt>Estimate item</dt>
            <dd>{entry.sourceLineItemLabel ?? "No longer in the approved Estimate"}</dd>
          </div>
        ) : null}
      </dl>
    ) : null}
    {canReadDocuments ? (
      <SupportingDocumentActions
        supportingDocument={entry.supportingDocument}
        getFile={() => getFinanceSupportingDocument(projectId, entry.id)}
      />
    ) : entry.supportingDocument ? (
      <span className="supporting-document supporting-document--restricted">Supporting document access restricted</span>
    ) : (
      <span className="supporting-document supporting-document--missing">No supporting document</span>
    )}
  </div>;
}

function financeEntryLabel(entry: { type: "direct_spend" | "overhead"; expenseClass: "procurement" | "employee_payment" | "other" | null }) {
  if (entry.type === "overhead") return "Overhead";
  if (entry.expenseClass === "procurement") return "Procurement cost";
  if (entry.expenseClass === "employee_payment") return "Employee payment";
  return "Other project expense";
}

function deadlineLabel(bucket: Pick<ProjectFinanceBucket, "deadlineStatus" | "overdueDays" | "overdueTaskCount">) {
  switch (bucket.deadlineStatus) {
    case "unavailable":
      return "Deadline unavailable";
    case "overdue":
      return `${bucket.overdueDays} days late · ${bucket.overdueTaskCount} overdue ${bucket.overdueTaskCount === 1 ? "task" : "tasks"}`;
    case "completed_late":
      return "Completed after deadline";
    case "completed_on_time":
      return "Completed on time";
    case "completed_date_unknown":
      return "Completion date unavailable";
    case "on_track":
      return bucket.overdueTaskCount > 0
        ? `On track · ${bucket.overdueTaskCount} overdue ${bucket.overdueTaskCount === 1 ? "task" : "tasks"}`
        : "On track";
  }
}

function financeError(error: unknown) {
  return error instanceof ApiError ? error.message : "Project finance could not be loaded.";
}

function financeRequestKey() {
  return globalThis.crypto?.randomUUID?.() ?? `finance-${Date.now()}-${Math.random()}`;
}
