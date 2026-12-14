import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ApiError } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { hasFrontendPermission } from "../../auth/authorization";
import { Button } from "../../components/ui/Button";
import { InlineMessage } from "../../components/ui/InlineMessage";
import { PageState } from "../../components/ui/PageState";
import { knowledgeQueryKeys } from "../ai-estimator-knowledge/knowledgeQueryKeys";
import { basketDeletionState } from "../ai-estimator-knowledge/basketDeletionNavigation";
import { syncVendorClassificationMutation } from "../ai-estimator-knowledge/knowledgeMutationSync";
import { VendorBasketAssignmentEditor } from "./VendorBasketAssignmentEditor";
import { getVendorDetail } from "./vendorProfileApi";
import { useProcurementVendorDraft } from "./ProcurementVendorDraftProvider";
import { ProcurementVendorEditor } from "./ProcurementVendorEditor";
import { VendorInductionStaffPanel } from "./VendorInductionStaffPanel";
import { VendorLoginAccessPanel } from "./VendorLoginAccessPanel";
import { invalidateVendorAccess } from "./vendorLoginAccessApi";
import { getVendorInduction, vendorInductionKeys } from "./vendorInductionApi";
import { procurementError, procurementRequestKey } from "./procurementPresentation";
import { projectProcurementKeys } from "./projectProcurementApi";
import { getVendorKpi, requestVendorKpi, saveProcurementVendorKpi, vendorKpiKeys } from "./vendorKpiApi";
import { VendorKpiAssessmentView, VendorKpiScoreForm } from "./VendorKpiScoreForm";
import { formatVendorKpiScore } from "./vendorKpiPresentation";
import type { VendorKpiRequestInput, VendorKpiSaveInput } from "../../../../shared/knowledge/vendorKpi";
import type { VendorActivation } from "../../../../shared/knowledge/vendorInduction";
import "./vendorKpi.css";
import "./vendorInduction.css";

const denied = (error: unknown) => error instanceof ApiError && (error.status === 401 || error.status === 403);
const conflict = (error: unknown) => error instanceof ApiError && error.status === 409;
const activationStatus = (activation: VendorActivation | undefined) => activation?.effectiveStatus === "active" ? "Active" : activation?.effectiveStatus === "under_review" ? "Under Review" : activation?.effectiveStatus === "inactive" ? "Inactive" : activation?.effectiveStatus === "archived" ? "Archived" : "Status unavailable";

function VendorActivationOverview({ activation, loading, error, onInduction, onKpi, onVerification }: {
  activation?: VendorActivation; loading: boolean; error: boolean;
  onInduction: () => void; onKpi: () => void; onVerification?: () => void;
}) {
  if (loading) return <section className="vendor-induction__activation" aria-label="Vendor activation"><h2>Vendor activation</h2><p>Loading activation requirements…</p></section>;
  if (error || !activation) return <section className="vendor-induction__activation" aria-label="Vendor activation"><h2>Vendor activation</h2><p>Availability is unavailable. Refresh the page before using this vendor for new work.</p></section>;
  const gates = [
    { title: "Induction", complete: activation.gates.inductionApproved, detail: activation.gates.inductionApproved ? "Submitted answers approved by Procurement" : "Vendor answers need Procurement approval", action: onInduction, label: "Open induction" },
    { title: "KPI", complete: activation.gates.vendorSelfKpiComplete && activation.gates.procurementKpiComplete, detail: [activation.gates.vendorSelfKpiComplete ? null : "Vendor self KPI missing", activation.gates.procurementKpiComplete ? null : "Procurement KPI missing"].filter(Boolean).join(" · ") || "Both assessments complete", action: onKpi, label: "Open KPI" },
    { title: "Verification", complete: activation.gates.profileComplete && activation.gates.physicalAddressVerified, detail: [activation.gates.profileComplete ? null : "Complete vendor profile", activation.gates.physicalAddressVerified ? null : "Confirm physical address"].filter(Boolean).join(" · ") || "Profile and physical address verified", action: onVerification, label: "Edit vendor" }
  ];
  return <section className="vendor-induction__activation" aria-label="Vendor activation"><div className="vendor-induction__section-heading"><div><h2>Vendor activation</h2><p>Vendor self KPI, Procurement KPI and approved induction are required for activation. Inactive and Archived vendors remain unavailable. Profile and physical address verification are tracked separately; unverified vendors have a ₹50,000 allocation cap.</p></div><strong className={`vendor-induction__availability vendor-induction__availability--${activation.effectiveStatus}`}>{activationStatus(activation)}</strong></div><div className="vendor-induction__gate-list">{gates.map((gate) => <div key={gate.title}><div><strong>{gate.title}</strong><span>{gate.complete ? "Complete" : "Pending"}</span><p>{gate.detail}</p></div>{!gate.complete && gate.action ? <Button variant="quiet" onClick={gate.action}>{gate.label}</Button> : null}</div>)}</div></section>;
}

export function VendorKpiStaffPage() {
  const { vendorId } = useParams<{ vendorId: string }>();
  const auth = useAuth();
  const client = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const deletionReturn = basketDeletionState(location.state, "basketDeletionReturn");
  const [assignmentsOpen, setAssignmentsOpen] = useState(false);
  const assignmentButton = useRef<HTMLButtonElement>(null);
  const vendorDraftState = useProcurementVendorDraft();
  const resumeButton = useRef<HTMLButtonElement>(null);
  const [resuming, setResuming] = useState(false);
  const [basketSubmitted, setBasketSubmitted] = useState(false);
  const actorId = auth.user?.id ?? "";
  const staffRole = auth.user?.role === "procurement" || auth.user?.role === "super_admin";
  const canRead = staffRole && hasFrontendPermission(auth.authorization, "procurement.vendor_kpi.read");
  const canReadInduction = staffRole && hasFrontendPermission(auth.authorization, "procurement.vendor_induction.read");
  const canRate = staffRole && hasFrontendPermission(auth.authorization, "procurement.vendor_kpi.rate");
  const canRequest = staffRole && hasFrontendPermission(auth.authorization, "procurement.vendor_kpi.request") && hasFrontendPermission(auth.authorization, "procurement.vendor_induction.request");
  const canEdit = staffRole && hasFrontendPermission(auth.authorization, "procurement.vendor_directory.update");
  const canReadDirectory = staffRole && hasFrontendPermission(auth.authorization, "procurement.vendor_directory.read");
  const canCorrectArchived = auth.user?.role === "super_admin" && hasFrontendPermission(auth.authorization, "ai_estimator_knowledge.configuration.lifecycle");
  const [editOpen, setEditOpen] = useState(false);
  const [sectionParams, setSectionParams] = useSearchParams();
  const section = sectionParams.get("section") === "induction" ? "induction" : "overview";
  const setSection = (next: "overview" | "induction") => setSectionParams(current => {
    const updated = new URLSearchParams(current);
    if (next === "induction") updated.set("section", next);
    else updated.delete("section");
    return updated;
  }, { replace: true, state: location.state });
  const [notice, setNotice] = useState("");
  const saveInput = useRef<VendorKpiSaveInput | null>(null);
  const requestInput = useRef<VendorKpiRequestInput | null>(null);
  const backPath = auth.user?.role === "super_admin" ? "/admin/procurement/vendors" : "/procurement/vendors";
  const query = useQuery({ queryKey: vendorKpiKeys.detail(actorId, vendorId ?? ""), queryFn: ({ signal }) => getVendorKpi(vendorId!, signal), enabled: canRead && Boolean(vendorId), gcTime: 0, refetchOnWindowFocus: true });
  const induction = useQuery({ queryKey: vendorInductionKeys.detail(actorId, vendorId ?? ""), queryFn: ({ signal }) => getVendorInduction(vendorId!, signal), enabled: canReadInduction && Boolean(vendorId), gcTime: 0, refetchOnWindowFocus: true });
  const privateDetail = useQuery({ queryKey: knowledgeQueryKeys.vendorDetail(vendorId ?? ""), queryFn: ({ signal }) => getVendorDetail(vendorId!, signal), enabled: canEdit && editOpen && Boolean(vendorId), gcTime: 0 });

  const accessDenied = !canRead || denied(query.error) || denied(privateDetail.error) || denied(induction.error);
  useEffect(() => { if (accessDenied) vendorDraftState.clear(); }, [accessDenied, vendorDraftState.clear]);
  function openEditor() {
    const retained = vendorDraftState.retained;
    if (retained && retained.base?.id !== vendorId) {
      setNotice("Resume your saved vendor draft from Vendors and save or discard it before editing another vendor."); return;
    }
    setResuming(Boolean(retained)); setEditOpen(true);
  }
  function openAssignments() {
    if (vendorDraftState.retained) {
      setNotice("Save or discard your retained vendor draft before changing basket assignments."); return;
    }
    setAssignmentsOpen(true);
  }
  function closeAssignments() { setAssignmentsOpen(false); requestAnimationFrame(() => assignmentButton.current?.focus()); }
  function closeEditor() { setEditOpen(false); if (resuming) vendorDraftState.clear(); setResuming(false); }
  async function refreshAffected() {
    await Promise.all([
      client.invalidateQueries({ queryKey: knowledgeQueryKeys.masterLists("vendors") }),
      client.invalidateQueries({ queryKey: knowledgeQueryKeys.vendorDirectoryOverview() }),
      client.invalidateQueries({ queryKey: knowledgeQueryKeys.vendorDetail(vendorId ?? "") }),
      client.invalidateQueries({ queryKey: projectProcurementKeys.vendors }),
      client.invalidateQueries({ queryKey: ["procurement", "vendor-suggestions"] }),
      client.invalidateQueries({ queryKey: vendorInductionKeys.detail(actorId, vendorId ?? "") }),
      invalidateVendorAccess(client)
    ]);
  }
  const save = useMutation({ mutationFn: (input: VendorKpiSaveInput) => saveProcurementVendorKpi(vendorId!, input), onSuccess: async (detail) => {
    if (detail.vendor.id !== vendorId) throw new Error("The saved KPI belongs to a different vendor.");
    client.setQueryData(vendorKpiKeys.detail(actorId, vendorId!), detail);
    saveInput.current = null;
    setNotice("Procurement KPI saved.");
    await refreshAffected();
  } });
  const request = useMutation({ mutationFn: (input: VendorKpiRequestInput) => requestVendorKpi(vendorId!, input), onSuccess: async (detail) => {
    if (detail.vendor.id !== vendorId) throw new Error("The request belongs to a different vendor.");
    client.setQueryData(vendorKpiKeys.detail(actorId, vendorId!), detail);
    requestInput.current = null;
    setNotice(detail.onboarding?.request?.status === "sent" ? "KPI and induction email sent with the outstanding vendor forms." : detail.onboarding?.request?.status === "failed" ? "Email delivery failed. You can retry the KPI and induction request." : "KPI and induction request is being processed. Refresh to check delivery.");
    await refreshAffected();
  } });

  async function saveScores(values: { scores: VendorKpiSaveInput["scores"]; comment: string | null }) {
    if (!query.data || !vendorId) return;
    if (!saveInput.current || JSON.stringify(saveInput.current.scores) !== JSON.stringify(values.scores) || saveInput.current.comment !== values.comment) {
      saveInput.current = { ...values, rubricVersion: query.data.rubricVersion, expectedRevision: query.data.procurementAssessment?.revision ?? null, idempotencyKey: procurementRequestKey() };
    }
    try { await save.mutateAsync(saveInput.current); } catch (error) {
      if (conflict(error)) { saveInput.current = null; void query.refetch(); }
    }
  }
  async function sendRequest() {
    if (!query.data?.onboarding || !vendorId || !canRequest) return;
    requestInput.current ??= { expectedRequestVersion: query.data.request?.version ?? null, expectedInductionRequestVersion: query.data.onboarding.expectedInductionRequestVersion, expectedOnboardingRequestVersion: query.data.onboarding.expectedOnboardingRequestVersion, idempotencyKey: procurementRequestKey() };
    try { await request.mutateAsync(requestInput.current); } catch (error) {
      if (conflict(error)) { requestInput.current = null; void query.refetch(); void induction.refetch(); }
    }
  }

  if (!canRead || !vendorId || denied(query.error) || denied(save.error) || denied(request.error) || denied(privateDetail.error) || denied(induction.error)) {
    return <PageState state="error" message="You do not have permission to view this vendor KPI." />;
  }
  if (query.isPending) return <PageState state="loading" message="Loading vendor KPI…" />;
  if (query.isError) return <PageState state="error" message={procurementError(query.error, "Vendor KPI could not be loaded.")} action={{ label: "Retry", onAction: () => void query.refetch() }} />;
  const detail = query.data;
  if (detail.vendor.id !== vendorId) return <PageState state="error" message="Vendor KPI identity changed. Refresh the directory." />;
  const { vendor } = detail;
  const type = vendor.vendorType;
  const onboarding = detail.onboarding;
  const canSendNow = onboarding?.requestEligibility === "ready" || (onboarding?.requestEligibility === "cooldown" && onboarding.request?.canResendAt && new Date(onboarding.request.canResendAt).getTime() <= Date.now());
  const requestAllowed = canRequest && vendor.status !== "archived" && vendor.emailAvailable && type && canSendNow;
  const requestLabel = onboarding?.request ? "Resend KPI and induction request" : "Request KPI and induction";
  const activation = induction.data?.vendor.id === vendorId ? induction.data.activation : undefined;

  return <main className="vendor-kpi vendor-kpi--staff" aria-labelledby="vendor-kpi-title">
    {deletionReturn ? <Link className="vendor-kpi__back" to={deletionReturn.path} state={{ basketDeletionTarget: deletionReturn }}>Back to basket deletion</Link>
      : <Link className="vendor-kpi__back" to={backPath}>Back to vendors</Link>}
    <header className="vendor-kpi__header"><div><p className="vendor-kpi__eyebrow">Procurement / Vendor details</p><div className="vendor-kpi__title-row"><h1 id="vendor-kpi-title">{vendor.name}</h1>{section === "overview" && requestAllowed ? <Button busy={request.isPending} onClick={() => void sendRequest()}>{requestLabel}</Button> : null}{section === "overview" ? <Button variant="secondary" busy={query.isFetching} onClick={() => { void query.refetch(); if (canReadInduction) void induction.refetch(); }}>Refresh KPI</Button> : null}</div><p>{vendor.code} · {type === "execution" ? "Execution vendor" : type === "supplier" ? "Supplier" : "Type not recorded"} · {activationStatus(activation)}</p></div><div className="vendor-kpi__official"><span>Official Vendor KPI</span><strong>{formatVendorKpiScore(detail.officialScoreBps)}</strong><small>Procurement rating</small></div></header>
    <nav className="vendor-induction__tabs" aria-label="Vendor detail sections"><button type="button" aria-current={section === "overview" ? "page" : undefined} onClick={() => setSection("overview")}>Overview</button><button type="button" aria-current={section === "induction" ? "page" : undefined} onClick={() => setSection("induction")}>Induction</button></nav>
    {section === "induction" ? !canReadInduction ? <PageState state="error" message="You do not have permission to view vendor induction." /> : induction.isPending ? <PageState state="loading" message="Loading vendor induction…" /> : induction.isError ? <PageState state="error" message={procurementError(induction.error, "Vendor induction could not be loaded.")} action={{ label: "Retry induction", onAction: () => void induction.refetch() }} /> : induction.data.vendor.id !== vendorId ? <PageState state="error" message="Vendor induction identity changed. Refresh the directory." /> : <VendorInductionStaffPanel vendorId={vendorId} detail={induction.data} refetch={() => void induction.refetch()} /> : <>
    <VendorActivationOverview activation={activation} loading={induction.isPending && canReadInduction} error={!canReadInduction || induction.isError} onInduction={() => setSection("induction")} onKpi={() => document.getElementById("vendor-kpi-assessments")?.scrollIntoView({ block: "start" })} onVerification={canEdit && vendor.status !== "archived" ? openEditor : undefined} />
    {notice ? <p className="vendor-kpi__notice" role="status">{notice}{basketSubmitted ? <> <Link to="/procurement/requests">View all my requests</Link></> : null}</p> : null}
    {vendorDraftState.retained?.base?.id === vendorId ? <Button ref={resumeButton} variant="secondary" onClick={openEditor}>Resume vendor draft</Button> : null}
    {request.isError ? <InlineMessage tone="error">{conflict(request.error) ? "The request state changed. Review the latest status and try again." : procurementError(request.error, "The KPI and induction request could not be sent. Retry when delivery is available.")}</InlineMessage> : null}
    {!onboarding ? <InlineMessage tone="warning">Onboarding status is unavailable. Refresh before requesting KPI and induction.</InlineMessage> : <section aria-label="Vendor onboarding" className="vendor-kpi__assessment">
      <h2>Vendor onboarding</h2>
      <p className="vendor-kpi__meta">Request the outstanding KPI and induction forms in one email. Completed submissions and approved induction are retained.</p>
      <p className="vendor-kpi__meta">Vendor KPI: {onboarding.kpiStatus === "submitted" ? "Submitted" : "Awaiting vendor"}. Induction: {({ required: "Awaiting vendor", awaiting_review: "Awaiting Procurement review", approved: "Approved", changes_requested: "Changes requested", rejected: "Rejected", reopened: "Reopened" })[onboarding.inductionStatus]}.</p>
      {onboarding.request ? <p className="vendor-kpi__request" role="status">Onboarding email: {onboarding.request.status}. {onboarding.request.status === "sent" ? `Links expire ${new Date(onboarding.request.expiresAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}.` : ""}</p> : null}
      {onboarding.requestEligibility === "missing_profile" ? <InlineMessage tone="warning">Complete the vendor type and profile email before requesting KPI and induction.</InlineMessage> : null}
      {onboarding.requestEligibility === "pending" ? <p className="vendor-kpi__meta">The email request is being processed. Refresh to check delivery.</p> : null}
      {onboarding.requestEligibility === "cooldown" && onboarding.request?.canResendAt ? <p className="vendor-kpi__meta">Request again after {new Date(onboarding.request.canResendAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}.</p> : null}
      {onboarding.requestEligibility === "awaiting_procurement" ? <p className="vendor-kpi__meta">Vendor submissions are complete. Procurement must finish its KPI rating and induction review before activation.</p> : null}
      {onboarding.requestEligibility === "complete" ? <p className="vendor-kpi__meta">KPI and induction onboarding is complete. Vendor availability follows the activation status above.</p> : null}
    </section>}
    <section className="vendor-kpi__identity" aria-label="Vendor details"><div><h2>Vendor details</h2><dl><div><dt>Work profile</dt><dd>{vendor.workProfile || "Not recorded"}</dd></div><div><dt>Main baskets</dt><dd>{vendor.mainBasketNames.join(", ") || "Not recorded"}</dd></div><div><dt>Sub baskets</dt><dd>{vendor.subBasketNames.join(", ") || "Not recorded"}</dd></div></dl></div><div className="knowledge-dialog-actions">{canReadDirectory && canEdit && (vendor.status !== "archived" || canCorrectArchived) ? <Button ref={assignmentButton} variant="secondary" disabled={editOpen || assignmentsOpen} onClick={openAssignments}>Manage basket assignments</Button> : null}{canEdit && vendor.status !== "archived" ? <Button variant="secondary" disabled={assignmentsOpen} onClick={openEditor}>Edit vendor</Button> : null}</div></section>
    <VendorLoginAccessPanel vendorId={vendorId} contactEditing={editOpen} onEditContact={canEdit && vendor.status !== "archived" ? openEditor : undefined} />
    {type ? <div id="vendor-kpi-assessments" className="vendor-kpi__columns"><VendorKpiAssessmentView title="Vendor self rating" assessment={detail.selfAssessment} type={type} />{canRate && vendor.status !== "archived" ? <VendorKpiScoreForm key={`${type}-${detail.procurementAssessment?.revision ?? 0}`} title="Procurement rating" type={type} initial={detail.procurementAssessment} busy={save.isPending} submitLabel="Save Procurement KPI" error={save.isError ? conflict(save.error) ? "The KPI changed while you were editing. Review the latest scores before saving." : procurementError(save.error, "The KPI could not be saved. Retry or refresh to check its status.") : undefined} onSave={saveScores} /> : <VendorKpiAssessmentView title="Procurement rating" assessment={detail.procurementAssessment} type={type} />}</div> : <PageState state="empty" message="Set the vendor type before rating this vendor." />}
    {editOpen && canEdit ? privateDetail.isPending ? <PageState state="loading" message="Loading vendor editor…" /> : privateDetail.isError ? <InlineMessage tone="error">{procurementError(privateDetail.error, "Vendor details could not be loaded.")}<Button variant="secondary" onClick={() => setEditOpen(false)}>Close</Button></InlineMessage> : privateDetail.data ? <ProcurementVendorEditor retainedDraft={resuming ? vendorDraftState.retained ?? undefined : undefined} existing={privateDetail.data} canCreateBasket={hasFrontendPermission(auth.authorization, "procurement.vendor_classification.create")} canRequestMainBasket={auth.user?.role === "procurement" && hasFrontendPermission(auth.authorization, "procurement.vendor_basket_proposal.create")} canUpdate={canEdit} canCorrectBaseline={hasFrontendPermission(auth.authorization, "procurement.vendor_allocation_baseline.correct")} onClose={closeEditor} onRequestSubmitted={() => { setEditOpen(false); setResuming(false); setBasketSubmitted(true); setNotice("Request submitted to Super Admin. Your vendor draft is available to resume."); requestAnimationFrame(() => resumeButton.current?.focus()); }} onOpenRequests={() => { setEditOpen(false); setResuming(false); navigate("/procurement/requests"); }} onSaved={() => { if (resuming) vendorDraftState.clear(); setEditOpen(false); void query.refetch(); void induction.refetch(); void invalidateVendorAccess(client); }} /> : null : null}
    </>}
    {assignmentsOpen && canReadDirectory && canEdit && (vendor.status !== "archived" || canCorrectArchived) ? <VendorBasketAssignmentEditor key={`${actorId}:${vendorId}`} vendorId={vendorId} canUpdate={canEdit}
      origin={deletionReturn ?? undefined} onClose={closeAssignments} onSaved={async () => {
        await syncVendorClassificationMutation(client);
        setNotice("Basket assignments saved. Return to basket deletion to review the latest impact.");
        closeAssignments();
      }} /> : null}
  </main>;
}
