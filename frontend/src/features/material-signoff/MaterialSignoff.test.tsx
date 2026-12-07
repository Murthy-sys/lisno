import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { ApiError } from "../../api/client";
import { FeedbackProvider } from "../../components/feedback/FeedbackProvider";
import { authorizationFor } from "../../test/authFixtures";
import { renderWithQuery } from "../../test/render";
import { designSignoffFixture } from "../../test/fixtures/designSignoff";
import { DesignSignoffSection } from "../workflow/DesignSignoffSection";
import { signOffDesign } from "../workflow/projectWorkflowApi";
import { MaterialSignoffQueue } from "./MaterialSignoffQueue";
import { MaterialSignoffSection } from "./MaterialSignoffSection";
import { materialCostPreview, visibleMaterialAnswers } from "./MaterialQuestionFields";
import { materialSignoffKeys, readMaterialQueue, readMaterialSignoff, submitMaterialCommand, uploadMaterialEvidence, type MaterialItem, type MaterialSignoffView, type Template } from "./materialSignoffApi";

const session = vi.hoisted(() => ({ role: "designer" as "designer" | "procurement", writable: true }));
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => ({ user: { id: session.role, role: session.role }, authorization: authorizationFor(session.role, ["material_signoff.read", "material_signoff.queue", ...(session.writable ? ["material_signoff.manage" as const] : [])]) }) }));
vi.mock("./materialSignoffApi", async importOriginal => ({ ...await importOriginal<typeof import("./materialSignoffApi")>(),
  readMaterialSignoff: vi.fn(), readMaterialQueue: vi.fn(), submitMaterialCommand: vi.fn(), uploadMaterialEvidence: vi.fn()
}));
vi.mock("../leads/estimateCollaborationQueries", () => ({ refreshEstimateCollaboration: vi.fn().mockResolvedValue(undefined) }));
vi.mock("../procurement/procurementLifecycleQueries", () => ({ refreshProcurementLifecycle: vi.fn().mockResolvedValue(undefined) }));
vi.mock("../workflow/projectWorkflowApi", () => ({ signOffDesign: vi.fn() }));

const template: Template = { id: "template", version: 1, questions: [
  { id: "D04", stage: "designer", type: "radio", label: "Allow alternative brands?", options: [{ value: true, label: "Yes" }, { value: false, label: "No" }] },
  { id: "D05", stage: "designer", type: "multiselect", label: "Approved alternatives", source: "brands", conditions: [{ id: "D04", value: true }] },
  { id: "D13", stage: "designer", type: "file", label: "Final references" },
  { id: "P09", stage: "procurement", type: "number", label: "Proposed quantity" },
  { id: "P10", stage: "procurement", type: "currency", label: "Expected unit price" },
  { id: "P11", stage: "procurement", type: "calculated", label: "Expected total cost" },
  { id: "P13", stage: "procurement", type: "select", source: "vendors", label: "Approved vendor" },
  { id: "A06", stage: "approval", type: "textarea", label: "Designer remarks", requiredWhen: [{ id: "$decision", value: "clarify" }] },
  { id: "A07", stage: "approval", type: "checkbox", label: "Final approval confirmation", conditions: [{ id: "$decision", value: "approve" }] }
] };
const material = (key: string, description: string, patch: Partial<MaterialItem> = {}): MaterialItem => ({
  key, description, sourceLineItemKey: "line", mainLineId: "main", materialItemId: key, materialRevisionId: "revision", requiredQuantity: "5", unit: "sheet",
  templates: { designer: template, procurement: template, approval: template }, status: "draft", allowedActions: ["save_draft", "submit_requirements"], ...patch
});
const view = (items: MaterialItem[], patch: Partial<MaterialSignoffView> = {}): MaterialSignoffView => ({
  projectId: "project-1", source: { status: "available", digest: "a".repeat(64) }, ready: false,
  batch: { version: 1, status: "draft", updatedAt: "2026-12-06T09:00:00.000Z" }, items,
  options: { brands: [{ id: "brand", label: "Configured brand" }], vendors: [{ id: "vendor-1", label: "Assigned vendor", itemKeys: ["oak"] }, { id: "vendor-2", label: "Other vendor", itemKeys: ["teak"] }] }, ...patch
});
const show = () => {
  const page = renderWithQuery(<MaterialSignoffSection projectId="project-1" />);
  const trigger = screen.getByText("Handover checklist", { selector: "summary" });
  expect(trigger.closest("details")).not.toHaveAttribute("open");
  fireEvent.click(trigger);
  expect(trigger.closest("details")).toHaveAttribute("open");
  return page;
};
const designApproval = () => designSignoffFixture("project-1", { state: "awaiting_designer_signoff", signoff: null, canSignOff: true, procurementAllowed: false,
  clientSignoff: { id: "client-signoff", reviewRoundId: "design-round-1", designPlanVersion: 1, designScopeRevision: 1, sourceDigest: "a".repeat(64), signerId: "client-1", signedAt: "2026-12-06T09:00:00.000Z" } });
function renderSigningForm(approval = designApproval(), onRefresh?: () => Promise<unknown>) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = (current: typeof approval) => <QueryClientProvider client={queryClient}><FeedbackProvider>
    <DesignSignoffSection projectId="project-1" actorId="designer" materialReview view={current} onRefresh={onRefresh} />
  </FeedbackProvider></QueryClientProvider>;
  const page = render(tree(approval));
  return { queryClient, changeApproval: (current: typeof approval) => page.rerender(tree(current)) };
}
const signingConfirmation = () => screen.getByRole("checkbox", { name: /I confirm that the Client-approved design/ });
const signingButton = () => screen.getByRole("button", { name: "Sign off design" });
beforeEach(() => {
  vi.resetAllMocks(); session.role = "designer"; session.writable = true;
  vi.mocked(uploadMaterialEvidence).mockResolvedValue({ id: "reference-1", filename: "specification.pdf" });
});

describe("material sign-off staff views", () => {
  it("opens one collapsed Designer handover and saves and submits without any mapped materials", async () => {
    const checklist = { template, answers: {}, canEdit: true };
    const answers = { D04: false, D13: ["reference-1"] };
    const candidates = [material("oak", "Oak panel"), material("teak", "Teak panel")];
    const before = view([], {
      source: { status: "unavailable", digest: "a".repeat(64), reason: "Material mapping is unavailable." },
      manualCandidates: candidates, projectChecklist: checklist, handoverRequired: true
    });
    const draft = { ...before, projectChecklist: { ...checklist, answers, hasDraft: true }, batch: { ...before.batch!, version: 2 } };
    const receipt = { submittedVersion: 3, itemKeys: [], submittedBy: "Assigned Designer", submittedAt: "2026-12-06T09:00:00.000Z" };
    const submitted = {
      ...before, handover: receipt, batch: { ...before.batch!, version: 3 },
      projectChecklist: { ...checklist, answers, submitted: { template, answers } }
    };
    let current = before;
    vi.mocked(readMaterialSignoff).mockImplementation(async () => current);
    vi.mocked(submitMaterialCommand).mockImplementation(async (_id, command) => {
      current = command.action === "save_checklist" ? draft : submitted;
      return current;
    });
    renderSigningForm();

    const designerSignoff = screen.getByRole("region", { name: "Designer sign-off" });
    const handover = within(designerSignoff).getByRole("region", { name: "Designer handover" });
    const summary = within(handover).getByText("Designer handover", { selector: "summary" });
    expect(summary.closest("details")).not.toHaveAttribute("open");
    expect(within(handover).queryByRole("button", { name: "Submit checklist" })).not.toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(summary);

    const requirements = await within(handover).findByRole("group", { name: "Designer requirements" });
    expect(within(handover).getAllByRole("group", { name: "Designer requirements" })).toHaveLength(1);
    expect(within(handover).queryByText("Oak panel")).not.toBeInTheDocument();
    expect(within(handover).queryByText("Teak panel")).not.toBeInTheDocument();
    expect(within(handover).queryByText(/material quantity|material unit|material details/i)).not.toBeInTheDocument();
    const fields = within(requirements).getByRole("region", { name: "Designer checklist fields" });
    expect(fields).toHaveAttribute("tabindex", "0");
    expect(fields).toHaveClass("client-kickoff-checklist__scroll");
    fields.focus();
    expect(fields).toHaveFocus();
    await user.click(within(fields).getByRole("radio", { name: "Yes" }));
    await user.click(within(fields).getByRole("checkbox", { name: "Configured brand" }));
    await user.click(within(fields).getByRole("radio", { name: "No" }));
    expect(within(fields).queryByRole("checkbox", { name: "Configured brand" })).not.toBeInTheDocument();
    fireEvent.change(within(fields).getByLabelText("Final references"), {
      target: { files: [new File(["example"], "specification.pdf", { type: "application/pdf" })] }
    });
    await within(fields).findByText("specification.pdf");
    const save = within(handover).getByRole("button", { name: "Save draft" });
    expect(fields).not.toContainElement(save);
    expect(signingButton().closest("form")).not.toContainElement(save);
    await user.click(save);
    await waitFor(() => expect(submitMaterialCommand).toHaveBeenNthCalledWith(1, "project-1", {
      action: "save_checklist", answers, expectedVersion: 1, sourceDigest: before.source.digest, idempotencyKey: expect.any(String)
    }));
    expect(await within(handover).findByText("Checklist updated.")).toBeVisible();
    const submit = within(handover).getByRole("button", { name: "Submit checklist" });
    await waitFor(() => expect(submit).toBeEnabled());
    await user.click(submit);
    await waitFor(() => expect(submitMaterialCommand).toHaveBeenNthCalledWith(2, "project-1", {
      action: "submit_checklist", answers, expectedVersion: 2, sourceDigest: before.source.digest, idempotencyKey: expect.any(String)
    }));
    expect(await within(handover).findByText(/Checklist version 3 submitted/)).toBeVisible();
    expect(within(handover).getByText("Awaiting Procurement acknowledgment.")).toBeVisible();
    expect(within(handover).getAllByText("Allow alternative brands?")).toHaveLength(1);
    expect(signOffDesign).not.toHaveBeenCalled();
  });

  it("posts Procurement pricing in paise and uses only the selected material's vendor options", async () => {
    session.role = "procurement";
    const before = view([material("oak", "Oak panel", { status: "pending_procurement_review", allowedActions: ["submit_review"] })]);
    vi.mocked(readMaterialSignoff).mockResolvedValue(before);
    vi.mocked(submitMaterialCommand).mockResolvedValue(before);
    show();
    expect(screen.getByText("Handover checklist", { selector: "summary" })).toBeVisible();
    fireEvent.click(await screen.findByRole("button", { name: "Submit Procurement review" }));
    const drawer = screen.getByRole("dialog");
    const form = within(drawer).getByRole("form", { name: "Submit Procurement review" });
    fireEvent.change(within(form).getByLabelText("Proposed quantity"), { target: { value: "2.5" } });
    fireEvent.change(within(form).getByLabelText("Expected unit price"), { target: { value: "120.50" } });
    expect(within(form).getByText("₹301.25")).toBeVisible();
    const vendor = within(form).getByLabelText("Approved vendor");
    expect(within(vendor).queryByText("Other vendor")).not.toBeInTheDocument();
    fireEvent.change(vendor, { target: { value: "vendor-1" } });
    fireEvent.click(within(form).getByRole("button", { name: "Submit Procurement review" }));
    await waitFor(() => expect(submitMaterialCommand).toHaveBeenCalledWith("project-1", expect.objectContaining({
      action: "submit_review", itemKey: "oak", answers: { P09: 2.5, P10: 12050, P13: "vendor-1" }
    })));
  });

  it("compares a proposal and records the Designer decision on only the selected material", async () => {
    const choice = material("oak", "Oak panel", { status: "pending_designer_approval", allowedActions: ["decide"],
      brandName: "Original", approvedUnitPricePaise: 10000, approvedTotalPaise: 50000, proposal: {
        materialItemId: "alternative", description: "Alternative oak", brandName: "Alternative", vendorId: "vendor-1",
        vendorName: "Assigned vendor", quantity: "5", unit: "sheet", unitPricePaise: 12000, totalPaise: 60000,
        deliveryDate: "2026-12-07", variationPaise: 10000, variationBps: 2000, materialChanged: true, brandChanged: true,
        specificationChanged: false, priceReviewRequired: true
      } });
    const before = view([choice, material("teak", "Teak panel", { allowedActions: [] })]);
    vi.mocked(readMaterialSignoff).mockResolvedValue(before);
    vi.mocked(submitMaterialCommand).mockResolvedValue(before);
    renderSigningForm();
    const review = await screen.findByRole("button", { name: "Review proposal for Oak panel" });
    expect(review.closest("details")).toBeNull();
    expect(screen.queryByText("Teak panel")).not.toBeInTheDocument();
    await userEvent.click(review);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Alternative oak")).toBeVisible();
    expect(within(dialog).getByText("Price difference ₹100.00 (20%)")).toBeVisible();
    fireEvent.click(within(dialog).getByRole("radio", { name: "Request clarification" }));
    fireEvent.change(within(dialog).getByRole("textbox", { name: "Designer remarks" }), { target: { value: "Verify the finish." } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Submit decision" }));
    await waitFor(() => expect(submitMaterialCommand).toHaveBeenCalledWith("project-1", expect.objectContaining({
      action: "decide", itemKey: "oak", decision: "clarify", answers: { A06: "Verify the finish." }
    })));
  });

  it.each([false, true])("offers a separate clarification only for an item flagged by the backend (manual = %s)", async manual => {
    const handover = { submittedVersion: 5, submittedBy: "Assigned Designer", submittedAt: "2026-12-06T09:00:00.000Z" };
    const checklist = { template, answers: { D04: false } };
    const before = view([material("oak", "Oak panel", { manual }), material("teak", "Teak panel")], {
      handover, projectChecklist: { ...checklist, submitted: checklist, canEdit: true, blockingMaterialKeys: ["oak"] }
    });
    vi.mocked(readMaterialSignoff).mockResolvedValue(before);
    vi.mocked(submitMaterialCommand).mockResolvedValue(before);
    renderSigningForm();
    const user = userEvent.setup();
    const panel = await screen.findByText("Material clarifications", { selector: "summary" });
    expect(panel.closest("details")).not.toHaveAttribute("open");
    const checklistRegion = screen.getByRole("region", { name: "Designer handover" });
    expect(checklistRegion).not.toContainElement(panel);
    await user.click(panel);
    expect(screen.queryByText("Teak panel")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clarify Oak panel" }));
    const dialog = screen.getByRole("dialog", { name: "Submit material clarification" });
    await user.click(within(dialog).getByRole("radio", { name: "No" }));
    await user.click(within(dialog).getByRole("button", { name: "Submit material clarification" }));
    await waitFor(() => expect(submitMaterialCommand).toHaveBeenCalledWith("project-1", {
      action: "submit_requirements", items: [{ key: "oak", answers: { D04: false } }], expectedVersion: 1,
      sourceDigest: before.source.digest, idempotencyKey: expect.any(String)
    }));
  });

  it("explains when an existing manual review must be withdrawn", async () => {
    const checklist = { template, answers: { D04: false } };
    const reason = "The saved material unit no longer matches Configuration.";
    const before = view([material("oak", "Oak panel", { manual: true, followUpReason: reason, allowedActions: ["withdraw"] })], {
      projectChecklist: { ...checklist, submitted: checklist, canEdit: true, blockingMaterialKeys: ["oak"] }
    });
    vi.mocked(readMaterialSignoff).mockResolvedValue(before);
    vi.mocked(submitMaterialCommand).mockResolvedValue(before);
    renderSigningForm();
    const user = userEvent.setup();
    await user.click(await screen.findByText("Material clarifications", { selector: "summary" }));
    expect(screen.getByText(reason)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Withdraw Oak panel" }));
    const dialog = screen.getByRole("dialog", { name: "Withdraw material" });
    await user.type(within(dialog).getByRole("textbox", { name: "Remarks" }), "The saved unit changed.");
    await user.click(within(dialog).getByRole("button", { name: "Withdraw material" }));
    await waitFor(() => expect(submitMaterialCommand).toHaveBeenCalledWith("project-1", expect.objectContaining({
      action: "withdraw", itemKey: "oak", remarks: "The saved unit changed."
    })));
  });

  it("shows only assigned review links and denies access without the queue permission", async () => {
    session.role = "procurement";
    vi.mocked(readMaterialQueue).mockResolvedValue([{ projectId: "project-1", projectName: "Approved project", designerName: "Assigned Designer", status: "pending_procurement_review", updatedAt: "2026-12-06T09:00:00.000Z", submittedAt: "2026-12-06T09:00:00.000Z", materialCount: 2 }]);
    const tree = () => <MemoryRouter><MaterialSignoffQueue /></MemoryRouter>;
    const page = renderWithQuery(tree());
    fireEvent.click(screen.getByText("Handover checklist"));
    expect(await screen.findByRole("link", { name: "Approved project" })).toHaveAttribute("href", "/procurement/projects/project-1#material-signoff");
    page.unmount();
    session.role = "designer";
    renderWithQuery(tree());
    expect(screen.queryByText("Handover checklist")).not.toBeInTheDocument();
  });

  it("keeps final Designer sign-off locked when the current material source is unavailable", async () => {
    vi.mocked(readMaterialSignoff).mockResolvedValue(view([], { ready: false, source: { status: "unavailable", reason: "Current material scope is unavailable." } }));
    renderSigningForm();
    await waitFor(() => expect(signingButton()).toHaveAccessibleDescription("Current material scope is unavailable."));
    expect(signingConfirmation()).toBeDisabled();
    expect(signingButton()).toBeDisabled();
    const link = screen.getByRole("link", { name: "Go to handover checklist" });
    expect(link).toHaveAttribute("href", "#material-signoff");
    const checklist = screen.getByRole("region", { name: "Designer handover" });
    expect(checklist.querySelector("details")).not.toHaveAttribute("open");
    await userEvent.click(link);
    expect(checklist.querySelector("details")).toHaveAttribute("open");
    expect(checklist).toHaveAttribute("id", "material-signoff");
    expect(checklist).toHaveAttribute("tabindex", "-1");
  });

  it("shows the next action while waiting for Procurement review", async () => {
    vi.mocked(readMaterialSignoff).mockResolvedValue(view([], { batch: { version: 1, status: "pending_procurement_review", updatedAt: null } }));
    renderSigningForm();
    await waitFor(() => expect(signingButton()).toHaveAccessibleDescription(/Procurement must finish reviewing the materials/));
    expect(signingButton()).toBeDisabled();
  });

  it("keeps verified controls usable during polling and verifies a different approved source before signing", async () => {
    const ready = view([], { ready: true });
    let finishPoll!: (next: MaterialSignoffView) => void;
    let finishNewApproval!: (next: MaterialSignoffView) => void;
    vi.mocked(readMaterialSignoff).mockResolvedValueOnce(ready)
      .mockImplementationOnce(() => new Promise(resolve => { finishPoll = resolve; }))
      .mockImplementationOnce(() => new Promise(resolve => { finishNewApproval = resolve; }));
    const approval = designApproval();
    const page = renderSigningForm(approval);
    await waitFor(() => expect(signingConfirmation()).toBeEnabled());
    expect(screen.getByText("Designer handover", { selector: "summary" })).toBeVisible();
    let polling!: Promise<void>;
    await act(async () => { polling = page.queryClient.refetchQueries({ queryKey: materialSignoffKeys.detail("project-1") }); });
    expect(readMaterialSignoff).toHaveBeenCalledTimes(2);
    fireEvent.click(signingConfirmation());
    expect(signingButton()).toBeEnabled();
    await act(async () => { finishPoll(ready); await polling; });
    page.changeApproval({ ...approval, source: { ...approval.source!, assignmentDigest: "c".repeat(64) } });
    await waitFor(() => expect(readMaterialSignoff).toHaveBeenCalledTimes(3));
    expect(signingConfirmation()).toBeDisabled();
    expect(signingConfirmation()).not.toBeChecked();
    await act(async () => finishNewApproval(ready));
    await waitFor(() => expect(signingConfirmation()).toBeEnabled());
  });

  it("refreshes material and design status after a conflict and accepts a fresh confirmation once ready", async () => {
    const ready = view([], { ready: true });
    const needsReview = view([], { batch: { version: 1, status: "pending_designer_approval", updatedAt: null } });
    vi.mocked(readMaterialSignoff).mockResolvedValueOnce(ready).mockResolvedValueOnce(needsReview).mockResolvedValue(ready);
    vi.mocked(signOffDesign).mockRejectedValueOnce(new ApiError(409, "MATERIAL_SIGNOFF_REQUIRED", "Material approvals changed."))
      .mockResolvedValue(designSignoffFixture());
    const refresh = vi.fn().mockResolvedValue(undefined);
    const page = renderSigningForm(designApproval(), refresh);
    await waitFor(() => expect(signingConfirmation()).toBeEnabled());
    fireEvent.click(signingConfirmation());
    fireEvent.click(signingButton());
    expect(await screen.findByRole("alert")).toHaveTextContent("Material approvals changed.");
    await waitFor(() => expect(signingButton()).toHaveAccessibleDescription(/Review and approve the open material proposals/));
    expect(refresh).toHaveBeenCalled();
    expect(signingConfirmation()).not.toBeChecked();
    await act(async () => { await page.queryClient.refetchQueries({ queryKey: materialSignoffKeys.detail("project-1") }); });
    await waitFor(() => expect(signingConfirmation()).toBeEnabled());
    fireEvent.click(signingConfirmation());
    fireEvent.click(signingButton());
    expect(await screen.findByText("Designer signoff recorded.")).toBeVisible();
  });

  it("offers a retry when it cannot check the handover checklist", async () => {
    vi.mocked(readMaterialSignoff).mockRejectedValueOnce(new TypeError("Network error")).mockResolvedValue(view([], { ready: true }));
    renderSigningForm();
    const retry = await screen.findByRole("button", { name: "Refresh handover checklist" });
    expect(signingButton()).toBeDisabled();
    fireEvent.click(retry);
    await waitFor(() => expect(signingConfirmation()).toBeEnabled());
  });

  it("suppresses previously cached detail when access is denied", async () => {
    vi.mocked(readMaterialSignoff).mockRejectedValue(new ApiError(403, "FORBIDDEN", "Hidden"));
    show();
    expect(await screen.findByText("You do not have permission to review handover checklist for this project.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Submit checklist" })).not.toBeInTheDocument();
  });

  it("lets Procurement acknowledge the exact project checklist version without material rows", async () => {
    session.role = "procurement";
    const receipt = { submittedVersion: 7, itemKeys: [], submittedBy: "Assigned Designer", submittedAt: "2026-12-06T09:00:00.000Z" };
    const pending = view([], {
      handoverRequired: true, handover: receipt, canAcknowledge: true, batch: { version: 9, status: "pending_procurement_review", updatedAt: null },
      projectChecklist: { template, answers: { D04: true, D05: ["brand"] }, canEdit: false, hasDraft: true,
        submitted: { template, answers: { D04: false } } }
    });
    const acknowledged = { ...pending, canAcknowledge: false,
      handover: { ...receipt, acknowledgedBy: "Assigned Buyer", acknowledgedAt: "2026-12-06T10:00:00.000Z" } };
    vi.mocked(readMaterialSignoff).mockResolvedValueOnce(pending).mockResolvedValue(acknowledged);
    vi.mocked(submitMaterialCommand).mockResolvedValue(acknowledged);
    show();
    const shared = await screen.findByRole("region", { name: "Submitted Designer requirements" });
    expect(within(shared).getByText("No")).toBeVisible();
    expect(within(shared).queryByText("Configured brand")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit checklist" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Acknowledge checklist" }));
    await waitFor(() => expect(submitMaterialCommand).toHaveBeenCalledWith("project-1", {
      action: "acknowledge_checklist", submittedVersion: 7, expectedVersion: 9, sourceDigest: pending.source.digest, idempotencyKey: expect.any(String)
    }));
    expect(await screen.findByText(/Acknowledged by Assigned Buyer/)).toBeVisible();
  });

  it("keeps an included item's scoped requirements available in its Procurement review", async () => {
    session.role = "procurement";
    const scoped: Template = { ...template, id: "oak-specific", questions: [...template.questions,
      { id: "D99", stage: "designer", type: "textarea", label: "Scoped installation note" }] };
    const submitted = { template, answers: { D04: false } };
    vi.mocked(readMaterialSignoff).mockResolvedValue(view([
      material("oak", "Oak panel", { templates: { designer: scoped }, answers: { designer: { D04: false, D99: "Use concealed fixings." } }, allowedActions: ["submit_review"] })
    ], {
      handover: { submittedVersion: 7, itemKeys: ["oak"], submittedBy: "Assigned Designer", submittedAt: "2026-12-06T09:00:00.000Z" },
      projectChecklist: { ...submitted, submitted, canEdit: false }
    }));
    show();
    const shared = await screen.findByRole("region", { name: "Submitted Designer requirements" });
    expect(within(shared).queryByText("Scoped installation note")).not.toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(screen.getByText("Oak panel"));
    await user.click(screen.getByText("Designer requirements", { selector: "summary" }));
    expect(screen.getByText("Use concealed fixings.")).toBeVisible();
  });

  it("keeps legacy item evidence readable and acknowledges its receipt", async () => {
    session.role = "procurement";
    const submittedItem = material("oak", "Oak panel", {
      manual: true, requiredQuantity: "3.5", answers: { designer: { D04: false } }, allowedActions: ["submit_review"], status: "pending_procurement_review"
    });
    const submitted = { submittedVersion: 7, itemKeys: ["oak", "teak"], submittedBy: "Assigned Designer", submittedAt: "2026-12-06T09:00:00.000Z" };
    const pending = view([submittedItem, material("teak", "Teak panel", { answers: { designer: { D04: false } }, allowedActions: ["submit_review"] }),
      material("pine", "Earlier Pine panel", { answers: { designer: { D04: true } }, allowedActions: [] })], { handoverRequired: true, handover: submitted, canAcknowledge: true,
      batch: { version: 9, status: "pending_procurement_review", updatedAt: null } });
    const after = { ...pending, canAcknowledge: false, handover: { ...submitted, acknowledgedBy: "Assigned Buyer", acknowledgedAt: "2026-12-06T10:00:00.000Z" } };
    vi.mocked(readMaterialSignoff).mockResolvedValueOnce(pending).mockResolvedValue(after);
    vi.mocked(submitMaterialCommand).mockResolvedValue(after);
    show();
    const user = userEvent.setup();
    const shared = await screen.findByRole("region", { name: "Submitted Designer requirements" });
    expect(within(shared).getByText("Oak panel, Teak panel")).toBeVisible();
    expect(within(shared).queryByText(/Earlier Pine panel/)).not.toBeInTheDocument();
    expect(within(shared).getAllByText("Allow alternative brands?")).toHaveLength(1);
    expect(within(shared).queryByText(/3\.5 sheet/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Material quantity")).not.toBeInTheDocument();
    await user.click(screen.getByText("Oak panel"));
    await user.click(screen.getAllByRole("button", { name: "View material details" })[0]!);
    const panel = screen.getByRole("dialog", { name: "Material details" });
    expect(within(panel).getByText("3.5")).toBeVisible();
    expect(within(panel).getByText("sheet")).toBeVisible();
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Acknowledge checklist" }));
    await waitFor(() => expect(submitMaterialCommand).toHaveBeenCalledWith("project-1", expect.objectContaining({
      action: "acknowledge_checklist", submittedVersion: 7, expectedVersion: 9, sourceDigest: pending.source.digest
    })));
    expect(await screen.findByText(/Acknowledged by Assigned Buyer/)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Acknowledge checklist" })).not.toBeInTheDocument();
  });

  it("preserves earlier submissions with differing answers inside the submitted checklist", async () => {
    session.role = "procurement";
    vi.mocked(readMaterialSignoff).mockResolvedValue(view([
      material("oak", "Oak panel", { answers: { designer: { D04: false } }, allowedActions: [] }),
      material("teak", "Teak panel", { answers: { designer: { D04: true, D05: ["brand"] } }, allowedActions: [] })
    ], { handover: { submittedVersion: 5, itemKeys: ["oak", "teak"], submittedBy: "Assigned Designer", submittedAt: "2026-12-06T09:00:00.000Z" } }));
    show();
    const shared = await screen.findByRole("region", { name: "Submitted Designer requirements" });
    expect(within(shared).getByText("Oak panel")).toBeVisible();
    expect(within(shared).getByText("Teak panel")).toBeVisible();
    expect(within(shared).getByText("No")).toBeVisible();
    expect(within(shared).getByText("Yes")).toBeVisible();
    expect(within(shared).getByText("Configured brand")).toBeVisible();
  });

  it("shows a common submitted answer once when a scoped template has an additional question", async () => {
    session.role = "procurement";
    const scoped: Template = { ...template, id: "teak", questions: [...template.questions,
      { id: "D99", stage: "designer", type: "textarea", label: "Scoped installation note" }] };
    vi.mocked(readMaterialSignoff).mockResolvedValue(view([
      material("oak", "Oak panel", { answers: { designer: { D04: false } }, allowedActions: [] }),
      material("teak", "Teak panel", { templates: { designer: scoped }, answers: { designer: { D04: false, D99: "Use concealed fixings." } }, allowedActions: [] })
    ], { handover: { submittedVersion: 5, itemKeys: ["oak", "teak"], submittedBy: "Assigned Designer", submittedAt: "2026-12-06T09:00:00.000Z" } }));
    show();
    const shared = await screen.findByRole("region", { name: "Submitted Designer requirements" });
    expect(within(shared).getAllByText("Allow alternative brands?")).toHaveLength(1);
    expect(within(shared).getByText("Oak panel, Teak panel")).toBeVisible();
    expect(within(shared).getByText("Scoped installation note")).toBeVisible();
    expect(within(shared).getByText("Teak panel")).toBeVisible();
  });

  it("shows the submitted checklist without a second empty checklist for optional materials", async () => {
    vi.mocked(readMaterialSignoff).mockResolvedValue(view([
      material("oak", "Oak panel", { answers: { designer: { D04: false } }, allowedActions: [] })
    ], {
      manualCandidates: [material("teak", "Teak panel", { manual: true })],
      handover: { submittedVersion: 5, itemKeys: ["oak"], submittedBy: "Assigned Designer", submittedAt: "2026-12-06T09:00:00.000Z" }
    }));
    renderSigningForm();
    await userEvent.click(screen.getByText("Designer handover", { selector: "summary" }));
    const submitted = await screen.findByRole("region", { name: "Submitted Designer requirements" });
    const submittedFields = within(submitted).getByRole("region", { name: "Submitted Designer checklist fields" });
    expect(submittedFields).toHaveAttribute("tabindex", "0");
    expect(within(submittedFields).getByText("Allow alternative brands?")).toBeVisible();
    expect(screen.queryByRole("group", { name: "Designer requirements" })).not.toBeInTheDocument();
    expect(screen.queryByText("Teak panel")).not.toBeInTheDocument();
  });

  it("keeps Procurement in the waiting state until the Designer submits", async () => {
    session.role = "procurement";
    vi.mocked(readMaterialSignoff).mockResolvedValue(view([], { handoverRequired: true, handover: null }));
    show();
    expect(await screen.findByText("Awaiting Designer submission.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Acknowledge checklist" })).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Designer requirements" })).not.toBeInTheDocument();
  });

  it("explains when Procurement has no eligible scope for a checklist", async () => {
    session.role = "procurement";
    vi.mocked(readMaterialSignoff).mockResolvedValue(view([], { ready: true, handoverRequired: false, handover: null }));
    show();
    expect(await screen.findByText("No checklist is required for this project.")).toBeVisible();
    expect(screen.queryByText("Awaiting Designer submission.")).not.toBeInTheDocument();
  });

  it("requires acknowledgment and separate feasibility review before a new sign-off", async () => {
    const receipt = { submittedVersion: 7, submittedBy: "Assigned Designer", submittedAt: "2026-12-06T09:00:00.000Z" };
    const reviewed = { ...receipt, acknowledgedBy: "Assigned Buyer", acknowledgedAt: "2026-12-06T10:00:00.000Z" };
    vi.mocked(readMaterialSignoff)
      .mockResolvedValueOnce(view([], { handoverRequired: true, handover: receipt, ready: true }))
      .mockResolvedValueOnce(view([], { handoverRequired: true, handover: reviewed, ready: true, manualReviewsPending: true,
        batch: { version: 8, status: "pending_procurement_review", updatedAt: null } }))
      .mockResolvedValue(view([], { handoverRequired: true, handover: reviewed, ready: true, manualReviewsPending: false }));
    const page = renderSigningForm();
    await waitFor(() => expect(signingButton()).toHaveAccessibleDescription(/Procurement must acknowledge the submitted checklist/));
    expect(signingConfirmation()).toBeDisabled();
    await act(async () => { await page.queryClient.refetchQueries({ queryKey: materialSignoffKeys.detail("project-1") }); });
    await waitFor(() => expect(signingButton()).toHaveAccessibleDescription(/Procurement must finish reviewing the materials/));
    expect(signingConfirmation()).toBeDisabled();
    await act(async () => { await page.queryClient.refetchQueries({ queryKey: materialSignoffKeys.detail("project-1") }); });
    await waitFor(() => expect(signingConfirmation()).toBeEnabled());
  });
});

it("normalizes form values and excludes hidden and calculated responses", () => {
  expect(visibleMaterialAnswers(template, "procurement", { P09: "2.5", P10: "120.50", P11: "300", P13: "vendor-1" }))
    .toEqual({ P09: 2.5, P10: 12050, P13: "vendor-1" });
  expect(visibleMaterialAnswers(template, "designer", { D04: false, D05: ["brand"] })).toEqual({ D04: false });
  expect(materialCostPreview("0.333", 300)).toBe(100);
});
