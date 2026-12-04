import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { describe, expect, it, vi } from "vitest";

import { CLIENT_KICKOFF_SECTIONS, CLIENT_KICKOFF_STATEMENTS } from "../../../../shared/projects/clientKickoffFields";
import { apiClient } from "../../api/client";
import { WorkflowStageActions } from "./WorkflowStageActions";
import { openFurnitureItem } from "./furnitureDisclosureTestUtils";
import { performDesignWorkflowAction, projectWorkflowKeys, type DesignWorkflowAction, type DesignWorkflowStage, type DesignWorkflowView } from "./projectWorkflowApi";

const acknowledgementLabel = "I acknowledge that the design flow has been handed over to me after initial payment.";
const quotationAcknowledgementLabel = "I acknowledge the design handover for the current Client-approved quotation.";

function fixture(action?: DesignWorkflowAction) {
  const stage: DesignWorkflowStage = {
    id: "project-a:keys", type: "key_collection", name: "Key Collection", order: 2,
    dependencyStageIds: [], status: "in_progress", progress: 0, deadlineAt: null, deadlineTaskId: null, tasks: [],
    operational: {
      status: "in_progress", version: 4, availableActions: action ? [action] : [],
      timing: { state: "not_applicable", startsAt: null, targetAt: null, originalTargetAt: null, endsAt: null, remainingMs: null, band: null, clockOwner: null, designerElapsedMs: 0, clientElapsedMs: 0 },
      blockingReasons: [], facts: [], history: [],
      rooms: [{ id: "room-bedroom", name: "Bedroom", required: true, hasDimensions: false, canProceed: false }, { id: "room-living", name: "Living room", required: true, hasDimensions: false, canProceed: false }]
    }
  };
  const workflow: DesignWorkflowView = { projectId: "project-a", projectName: "Project A", serverNow: "2026-09-11T09:00:00.000Z", projectStages: [stage], floors: [], furnitureRooms: [{ id: "room-bedroom", name: "Bedroom", estimateItems: [{ id: "estimate-bedroom", name: "Wardrobe", catalogueId: "wardrobe", specification: "Oak", quantity: 1, uom: "nos" }] }, { id: "room-living", name: "Living room", estimateItems: [{ id: "estimate-living", name: "Sofa", catalogueId: "sofa", specification: "Grey", quantity: 1, uom: "nos" }] }], measurementDesigners: [{ id: "designer-b", name: "Assigned Designer B" }] };
  return { stage, workflow };
}

function setup(action?: DesignWorkflowAction, expandKickoff = false) {
  const data = fixture(action);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const view = render(<WorkflowStageActions {...data} expandKickoff={expandKickoff} />, { wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> });
  return { ...view, ...data, client };
}

describe("WorkflowStageActions", () => {
  const kickoffHeader = { projectId: "project-a", clientName: "Client A", designer: "Designer A",
    handoffSignedAt: "2026-09-11T08:00:00.000Z", kickoffAt: null };

  it("renders all Designer checklist sections and saves a draft with multiselect, upload and remarks fields", async () => {
    const post = vi.spyOn(apiClient, "post").mockResolvedValue({ version: 5 });
    const user = userEvent.setup();
    const { stage, workflow } = fixture({ id: "client_kickoff_checklist_save", label: "Save checklist", actor: "designer", requiresProof: false });
    stage.type = "client_kickoff";
    stage.operational!.clientKickoffChecklist = { version: 0, header: kickoffHeader, answers: {}, canEdit: true,
      designerSignedAt: null, clientAcknowledgedAt: null };
    const client = new QueryClient();
    render(<QueryClientProvider client={client}><WorkflowStageActions stage={stage} workflow={workflow} presentation="designer" /></QueryClientProvider>);
    await user.click(screen.getByText("Client Kick off checklist"));
    for (const section of CLIENT_KICKOFF_SECTIONS) expect(screen.getByRole("region", { name: section.title })).toBeVisible();
    await user.click(screen.getAllByText("Select attendees", { selector: "span" })[0]!.closest("summary")!);
    await user.click(screen.getByRole("checkbox", { name: "Decision-maker" }));
    await user.click(screen.getByRole("checkbox", { name: "Spouse" }));
    await user.selectOptions(screen.getByRole("combobox", { name: "Site photos or video" }), "Pending");
    await user.type(screen.getByRole("textbox", { name: "Call details remarks (optional)" }), "Client wants to review lighting");
    await user.click(screen.getByRole("button", { name: "Save checklist draft" }));
    expect(await screen.findByText("Checklist draft saved.")).toBeVisible();
    expect(post).toHaveBeenCalledWith("/projects/project-a/design-workflow/actions", expect.objectContaining({
      action: "client_kickoff_checklist_save", expectedVersion: 4, data: {
        acknowledge: false, answers: { client_attendees: ["Decision-maker", "Spouse"], up_site_photos: "Pending", call_remarks: "Client wants to review lighting" }
      }
    }), { showGlobalLoader: false });
  });

  it("blocks signing until a pending upload has a due date and signs the validated checklist", async () => {
    const post = vi.spyOn(apiClient, "post").mockResolvedValue({ version: 5 });
    const user = userEvent.setup();
    const { stage, workflow } = fixture({ id: "client_kickoff_checklist_save", label: "Save checklist", actor: "designer", requiresProof: false });
    stage.type = "client_kickoff";
    const answers = Object.fromEntries(CLIENT_KICKOFF_SECTIONS.flatMap(section => section.fields.filter(field => !field.requiredWhenPending)
      .map(field => [field.key, field.kind === "boolean" ? true : field.kind === "date" ? "2026-09-15" : field.kind === "multi" ? [field.options![0]] : field.options![0]])));
    stage.operational!.clientKickoffChecklist = { version: 2, header: kickoffHeader, answers: { ...answers, up_site_photos: "Pending" }, canEdit: true,
      designerSignedAt: null, clientAcknowledgedAt: null };
    const client = new QueryClient();
    render(<QueryClientProvider client={client}><WorkflowStageActions stage={stage} workflow={workflow} presentation="designer" /></QueryClientProvider>);
    await user.click(screen.getByText("Client Kick off checklist"));
    const signCheckbox = screen.getByRole("checkbox", { name: CLIENT_KICKOFF_STATEMENTS.designer });
    await user.click(signCheckbox);
    await user.click(screen.getByRole("button", { name: "Sign checklist" }));
    expect(screen.getByText("Enter a due date for pending uploads.")).toBeVisible();
    expect(post).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/Pending uploads due by/), { target: { value: "2026-09-13" } });
    await user.click(signCheckbox);
    await user.click(screen.getByRole("button", { name: "Sign checklist" }));
    expect(await screen.findByText("Checklist signed. Awaiting Client acknowledgement.")).toBeVisible();
    expect(post).toHaveBeenCalledWith("/projects/project-a/design-workflow/actions", expect.objectContaining({
      action: "client_kickoff_checklist_save", expectedVersion: 4, data: {
        acknowledge: true, answers: { ...answers, up_site_photos: "Pending", uploads_due_date: "2026-09-13" }
      }
    }), { showGlobalLoader: false });
  });

  it("shows canonical signed answers when a draft becomes read-only during editing", async () => {
    const user = userEvent.setup();
    const { stage, workflow } = fixture({ id: "client_kickoff_checklist_save", label: "Save checklist", actor: "designer", requiresProof: false });
    stage.type = "client_kickoff";
    const checklist = { version: 2, header: kickoffHeader, answers: { call_remarks: "Saved remarks" }, canEdit: true,
      designerSignedAt: null, clientAcknowledgedAt: null };
    stage.operational!.clientKickoffChecklist = checklist;
    const client = new QueryClient();
    const view = render(<QueryClientProvider client={client}><WorkflowStageActions stage={stage} workflow={workflow} presentation="designer" /></QueryClientProvider>);
    await user.click(screen.getByText("Client Kick off checklist"));
    await user.type(screen.getByRole("textbox", { name: "Call details remarks (optional)" }), " changed locally");
    const signed = { ...stage, operational: { ...stage.operational!, availableActions: [], clientKickoffChecklist: {
      ...checklist, version: 3, canEdit: false, designerSignedAt: "2026-09-11T09:00:00.000Z"
    } } };
    view.rerender(<QueryClientProvider client={client}><WorkflowStageActions stage={signed} workflow={workflow} presentation="designer" /></QueryClientProvider>);
    expect(screen.getByText("Saved remarks")).toBeVisible();
    expect(screen.queryByText(/changed locally/)).not.toBeInTheDocument();
    expect(screen.queryByText("The checklist changed. Load the latest version to continue.")).not.toBeInTheDocument();
  });

  it("requires the Client to acknowledge the signed checklist version without showing Designer answers", async () => {
    const post = vi.spyOn(apiClient, "post").mockResolvedValue({ version: 5 });
    const user = userEvent.setup();
    const { stage, workflow } = fixture({ id: "client_kickoff_complete", label: "Complete Client Kick off", actor: "client", requiresProof: false });
    stage.type = "client_kickoff";
    stage.operational!.digitalHandoff = { eventId: "kickoff-event" };
    stage.operational!.clientKickoffChecklist = { version: 3,
      designerSignedAt: "2026-09-11T09:00:00.000Z", clientAcknowledgedAt: null };
    const client = new QueryClient();
    render(<QueryClientProvider client={client}><WorkflowStageActions stage={stage} workflow={workflow} presentation="client" /></QueryClientProvider>);
    expect(screen.queryByRole("region", { name: "Call details" })).not.toBeInTheDocument();
    const submit = screen.getByRole("button", { name: "Complete Client Kick off" });
    expect(submit).toBeDisabled();
    await user.click(screen.getByRole("checkbox", { name: CLIENT_KICKOFF_STATEMENTS.client }));
    await user.click(submit);
    await waitFor(() => expect(post).toHaveBeenCalledWith("/projects/project-a/design-workflow/actions", expect.objectContaining({
      action: "client_kickoff_complete", expectedVersion: 4, data: { confirmedHandoffEventId: "kickoff-event", checklistVersion: 3 }
    }), { showGlobalLoader: false }));
  });

  it("guards contextual action drafts while preserving the version and note", async () => {
    const user = userEvent.setup();
    setup({ id: "keys_received", label: "Mark keys received", actor: "designer", requiresProof: false });
    await user.click(screen.getByRole("button", { name: "Mark keys received" }));
    const panel = screen.getByRole("dialog", { name: "Mark keys received" });
    await user.type(within(panel).getByLabelText("Note"), "Keys collected from reception");
    await user.click(within(panel).getByRole("button", { name: "Cancel" }));
    await user.click(screen.getByRole("button", { name: "Keep editing" }));
    expect(within(panel).getByLabelText("Note")).toHaveValue("Keys collected from reception");
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Discard changes" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mark keys received" })).toBeEnabled();
  });

  it("keeps the kickoff control visible with the backend payment prerequisite", async () => {
    const post = vi.spyOn(apiClient, "postMultipartWithProgress");
    setup({ id: "internal_kickoff_complete", label: "Complete Internal Kick off and save", actor: "designer", requiresProof: false, disabledReason: "Awaiting initial payment received confirmation." }, true);
    const button = screen.getByRole("button", { name: "Complete Internal Kick off and save" });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription("Awaiting initial payment received confirmation.");
    expect(screen.getByText("Awaiting initial payment received confirmation.")).toBeVisible();
    await userEvent.setup().click(button);
    expect(screen.queryByRole("form")).not.toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });

  it("opens enabled kickoff acknowledgement directly and lets the Designer cancel and reopen it", async () => {
    setup({ id: "internal_kickoff_complete", label: "Complete Internal Kick off and save", actor: "designer", requiresProof: false }, true);
    expect(screen.getByRole("checkbox", { name: acknowledgementLabel })).toBeVisible();
    expect(screen.getByRole("button", { name: "Complete and save Internal Kick off" })).toBeDisabled();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("form")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Complete Internal Kick off and save" }));
    expect(screen.getByRole("form", { name: "Complete Internal Kick off and save" })).toBeVisible();
  });

  it("acknowledges the current Client-approved quotation without implying a mandatory Designer revision", () => {
    const action: DesignWorkflowAction = { id: "internal_kickoff_complete", label: "Complete Internal Kick off and save", actor: "designer", requiresProof: false };
    const { workflow, stage, rerender } = setup(action, true);
    rerender(<WorkflowStageActions
      expandKickoff
      workflow={{ ...workflow, initialPayment: { workflowVersion: 3, confirmedAt: null, canConfirm: false, version: 1, status: "awaiting_payment" } }}
      stage={stage}
    />);
    expect(screen.getByRole("checkbox", { name: quotationAcknowledgementLabel })).toBeVisible();
    expect(screen.queryByText(/following approval of the Designer-revised quotation/)).not.toBeInTheDocument();
  });

  it("retains the unsaved inline kickoff acknowledgement when cancellation is declined", async () => {
    setup({ id: "internal_kickoff_complete", label: "Complete Internal Kick off and save", actor: "designer", requiresProof: false }, true);
    const user = userEvent.setup();
    await user.click(screen.getByRole("checkbox", { name: acknowledgementLabel }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("alertdialog", { name: "Discard unsaved changes?" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Keep editing" }));
    expect(screen.getByRole("checkbox", { name: acknowledgementLabel })).toBeChecked();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("blocks an already open form when the backend disables its action without changing the workflow version", async () => {
    const action: DesignWorkflowAction = { id: "internal_kickoff_complete", label: "Complete Internal Kick off and save", actor: "designer", requiresProof: false };
    const post = vi.spyOn(apiClient, "post");
    const { workflow, stage, rerender } = setup(action, true);
    await userEvent.setup().click(screen.getByRole("checkbox", { name: acknowledgementLabel }));
    rerender(<WorkflowStageActions expandKickoff workflow={workflow} stage={{ ...stage, operational: { ...stage.operational!, availableActions: [{ ...action, disabledReason: "Awaiting initial payment received confirmation." }] } }} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Awaiting initial payment received confirmation.");
    expect(screen.getByRole("button", { name: "Complete and save Internal Kick off" })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: acknowledgementLabel })).toBeChecked();
    fireEvent.submit(screen.getByRole("form", { name: action.label }));
    expect(post).not.toHaveBeenCalled();
  });

  it("renders no action button without an authoritative capability", () => {
    setup();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("records the same Client handover without representative proof and refreshes dependent data", async () => {
    const post = vi.spyOn(apiClient, "post").mockResolvedValue({ version: 5 });
    const user = userEvent.setup();
    const { client } = setup({ id: "keys_handed_over", label: "Mark keys handed over", actor: "client", requiresProof: false });
    const invalidate = vi.spyOn(client, "invalidateQueries");
    await user.click(screen.getByRole("button", { name: "Mark keys handed over" }));
    expect(screen.queryByLabelText(/proof/i)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Mark keys handed over" }));
    await screen.findByText("Action recorded. The project workflow has been updated.");
    expect(post).toHaveBeenCalledWith("/projects/project-a/design-workflow/actions", expect.objectContaining({ expectedVersion: 4, stageId: "project-a:keys", action: "keys_handed_over", idempotencyKey: expect.any(String) }), { showGlobalLoader: false });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: projectWorkflowKeys.all });
  });

  it("keeps representative evidence upload busy through persistence and prevents duplicate actions", async () => {
    let resolve!: (value: { version: number }) => void;
    let updateProgress!: (percent: number) => void;
    const pending = new Promise<{ version: number }>((done) => { resolve = done; });
    const upload = vi.spyOn(apiClient, "postMultipartWithProgress").mockImplementation(async <T,>(_path: string, _data: FormData, progress: (percent: number) => void): Promise<T> => { updateProgress = progress; return await pending as T; });
    const user = userEvent.setup();
    setup({ id: "keys_handed_over", label: "Mark keys handed over", actor: "client", requiresProof: true });
    await user.click(screen.getByRole("button", { name: "Mark keys handed over" }));
    expect(screen.getByLabelText(/Client action proof/)).toBeRequired();
    await user.upload(screen.getByLabelText(/Client action proof/), new File(["proof"], "handover.pdf", { type: "application/pdf" }));
    const form = screen.getByRole("form", { name: "Mark keys handed over" });
    fireEvent.submit(form); fireEvent.submit(form);
    await waitFor(() => expect(upload).toHaveBeenCalledTimes(1));
    act(() => updateProgress(100));
    expect(screen.getByText("Saving action and evidence…")).toBeVisible();
    expect(screen.getByRole("button", { name: /Mark keys handed over/ })).toBeDisabled();
    const data = upload.mock.calls[0]![1];
    expect(data.get("stageId")).toBe("project-a:keys");
    expect(data.get("file")).toBeInstanceOf(File);
    await act(async () => resolve({ version: 5 }));
    await screen.findByText("Action recorded. The project workflow has been updated.");
  });

  it("blocks a form whose server workflow version changed while it was open", async () => {
    const post = vi.spyOn(apiClient, "post");
    const user = userEvent.setup();
    const { workflow, stage, rerender } = setup({ id: "keys_received", label: "Mark keys received", actor: "designer", requiresProof: false });
    await user.click(screen.getByRole("button", { name: "Mark keys received" }));
    rerender(<WorkflowStageActions workflow={workflow} stage={{ ...stage, operational: { ...stage.operational!, version: 5 } }} />);
    expect(screen.getByRole("alert")).toHaveTextContent("workflow changed");
    fireEvent.submit(screen.getByRole("form", { name: "Mark keys received" }));
    expect(post).not.toHaveBeenCalled();
  });

  it("does not offer the retired furniture proceed bypass from an older response", () => {
    const post = vi.spyOn(apiClient, "post");
    setup({ id: "furniture_proceed", label: "Allow selected rooms to proceed", actor: "client", requiresProof: false });
    expect(screen.queryByRole("button", { name: "Allow selected rooms to proceed" })).not.toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });

  it("records an explicit no-furniture declaration without inventing a room", async () => {
    const post = vi.spyOn(apiClient, "post").mockResolvedValue({ version: 5 });
    const user = userEvent.setup();
    setup({ id: "furniture_scope", label: "Set furniture requirement", actor: "designer", requiresProof: false });
    await user.click(screen.getByRole("button", { name: "Set furniture requirement" }));
    await user.click(screen.getByRole("checkbox", { name: "No existing furniture dimensions are needed" }));
    await user.click(screen.getByRole("button", { name: "Set furniture requirement" }));
    await waitFor(() => expect(post).toHaveBeenCalled());
    expect(post.mock.calls[0]![1]).toEqual(expect.objectContaining({ data: { rooms: [], notApplicable: true } }));
  });

  it("submits measurements for required rooms and applicability for every canonical room", async () => {
    const post = vi.spyOn(apiClient, "postMultipartWithProgress").mockResolvedValue({ version: 5 });
    vi.spyOn(apiClient, "get").mockResolvedValue([{ id: "uom-mm", code: "mm", name: "Millimetres", decimalScale: 3 }]);
    const user = userEvent.setup();
    setup({ id: "furniture_scope", label: "Set furniture requirement", actor: "designer", requiresProof: false });
    await user.click(screen.getByRole("button", { name: "Set furniture requirement" }));
    await user.click(screen.getByRole("checkbox", { name: "Bedroom" }));
    await openFurnitureItem(user, "Bedroom", "Wardrobe");
    await user.type(screen.getByRole("spinbutton", { name: "Length" }), "2100");
    await user.type(screen.getByRole("spinbutton", { name: "Width" }), "900");
    expect(screen.getByRole("spinbutton", { name: "Height" })).not.toBeRequired();
    await user.selectOptions(screen.getByRole("combobox", { name: "Dimension unit" }), "mm");
    const proof = new File(["dimensions"], "furniture.pdf", { type: "application/pdf" });
    await user.upload(screen.getByLabelText(/Furniture dimensions document/), proof);
    fireEvent.submit(screen.getByRole("form"));
    await waitFor(() => expect(post).toHaveBeenCalled());
    expect(JSON.parse(post.mock.calls[0]![1].get("data") as string)).toEqual({
      rooms: [{ id: "room-bedroom", required: true }, { id: "room-living", required: false }], notApplicable: false,
      dimensions: [{ roomId: "room-bedroom", items: [{ estimateItemId: "estimate-bedroom", length: 2100, width: 900, measurementType: "dimensions", dimensionUnit: "mm" }] }]
    });
  });

  it("requires assignment from the supplied project design team and provides accessible controls", async () => {
    const post = vi.spyOn(apiClient, "post").mockResolvedValue({ version: 5 });
    const user = userEvent.setup();
    setup({ id: "measurement_assign", label: "Assign measurement taker", actor: "designer", requiresProof: false });
    await user.click(screen.getByRole("button", { name: "Assign measurement taker" }));
    const select = screen.getByRole("combobox", { name: "Measurement taker" });
    expect(within(select).getAllByRole("option")).toHaveLength(2);
    expect((await axe.run(document.body, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
    await user.selectOptions(select, "designer-b");
    await user.click(screen.getByRole("button", { name: "Assign measurement taker" }));
    await waitFor(() => expect(post).toHaveBeenCalled());
    expect(post.mock.calls[0]![1]).toEqual(expect.objectContaining({ data: { designerId: "designer-b" } }));
  });

  it("requires a reason before Client stops the entire workflow clock", async () => {
    const post = vi.spyOn(apiClient, "post");
    const user = userEvent.setup();
    setup({ id: "measurement_access_block", label: "Report site access unavailable", actor: "client", requiresProof: false });
    await user.click(screen.getByRole("button", { name: "Report site access unavailable" }));
    fireEvent.submit(screen.getByRole("form", { name: "Report site access unavailable" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Add a reason");
    expect(post).not.toHaveBeenCalled();
  });

  it("shows immutable actor history with representation and authenticated evidence access", async () => {
    const data = fixture();
    data.stage.operational!.history = [{ id: "event-client", action: "keys_handed_over", actorName: "Sales Manager A", actorRole: "admin", onBehalfOfClient: true, at: "2026-09-11T09:00:00.000Z", note: "Client confirmed key handover.", proofAvailable: true }];
    render(<WorkflowStageActions {...data} />);
    await userEvent.setup().click(screen.getByText("Action history"));
    expect(screen.getByText(/Sales Manager A.*On behalf of Client/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Download evidence" })).toBeVisible();
  });

  it("requires explicit design receipt acknowledgement and meeting without an uploaded checklist before the Designer completes kickoff", async () => {
    const post = vi.spyOn(apiClient, "post").mockResolvedValue({ version: 5 });
    const user = userEvent.setup();
    setup({ id: "internal_kickoff_complete", label: "Complete Internal Kick off", actor: "designer", requiresProof: true });
    await user.click(screen.getByRole("button", { name: "Complete Internal Kick off" }));
    const checkbox = screen.getByRole("checkbox", { name: acknowledgementLabel });
    const save = screen.getByRole("button", { name: "Complete and save Internal Kick off" });
    expect(checkbox).toBeRequired();
    expect(save).toBeDisabled();
    fireEvent.submit(screen.getByRole("form"));
    expect(screen.getByRole("alert")).toHaveTextContent("Acknowledge receipt of the design flow");
    expect(post).not.toHaveBeenCalled();
    await user.click(checkbox);
    expect(screen.queryByLabelText(/checklist|Client action proof/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Note" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Supporting evidence is required/)).not.toBeInTheDocument();
    fireEvent.submit(screen.getByRole("form"));
    expect(screen.getByRole("alert")).toHaveTextContent("Choose the meeting date and time");
    fireEvent.change(screen.getByLabelText(/Meeting conducted at/), { target: { value: "2026-09-11T12:30" } });
    fireEvent.submit(screen.getByRole("form"));
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    const payload = post.mock.calls[0]![1];
    expect(payload).toMatchObject({ action: "internal_kickoff_complete", data: { designHandoverAcknowledged: true, meetingAt: new Date("2026-09-11T12:30").toISOString() } });
    expect(payload).not.toHaveProperty("file");
    expect(payload).not.toHaveProperty("note");
  });

  it("lets the Designer acknowledge and save receipt when no Design Manager is assigned", async () => {
    const post = vi.spyOn(apiClient, "post").mockResolvedValue({ version: 5 });
    const user = userEvent.setup();
    const { workflow } = setup({ id: "internal_kickoff_complete", label: "Complete Internal Kick off", actor: "designer", requiresProof: false });
    expect(workflow).not.toHaveProperty("kickoffManager");
    await user.click(screen.getByRole("button", { name: "Complete Internal Kick off" }));
    expect(screen.getByText("Design handover acknowledgement")).toBeVisible();
    expect(screen.queryByText(/Design Manager/)).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await user.click(screen.getByRole("checkbox", { name: acknowledgementLabel }));
    fireEvent.change(screen.getByLabelText(/Meeting conducted at/), { target: { value: "2026-09-11T12:30" } });
    expect(screen.getByRole("button", { name: "Complete and save Internal Kick off" })).toBeEnabled();
    fireEvent.submit(screen.getByRole("form"));
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    expect((post.mock.calls[0]![1] as { data: unknown }).data).toEqual({ designHandoverAcknowledged: true, meetingAt: new Date("2026-09-11T12:30").toISOString() });
  });

  it("preserves the receipt acknowledgement draft when unrelated manager metadata changes", async () => {
    const post = vi.spyOn(apiClient, "post").mockResolvedValue({ version: 5 });
    const user = userEvent.setup();
    const { workflow, stage, rerender } = setup({ id: "internal_kickoff_complete", label: "Complete Internal Kick off", actor: "designer", requiresProof: false });
    const firstLegacyWorkflow = { ...workflow, kickoffManager: { id: "manager-a", name: "Design Manager A" } };
    rerender(<WorkflowStageActions workflow={firstLegacyWorkflow} stage={stage} />);
    await user.click(screen.getByRole("button", { name: "Complete Internal Kick off" }));
    await user.click(screen.getByRole("checkbox", { name: acknowledgementLabel }));
    fireEvent.change(screen.getByLabelText(/Meeting conducted at/), { target: { value: "2026-09-11T12:30" } });
    const secondLegacyWorkflow = { ...workflow, kickoffManager: { id: "manager-b", name: "Design Manager B" } };
    rerender(<WorkflowStageActions workflow={secondLegacyWorkflow} stage={stage} />);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: acknowledgementLabel })).toBeChecked();
    expect(screen.getByLabelText(/Meeting conducted at/)).toHaveValue("2026-09-11T12:30");
    expect(screen.getByRole("button", { name: "Complete and save Internal Kick off" })).toBeEnabled();
    fireEvent.submit(screen.getByRole("form"));
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    expect((post.mock.calls[0]![1] as { data: unknown }).data).toEqual({ designHandoverAcknowledged: true, meetingAt: new Date("2026-09-11T12:30").toISOString() });
  });
});

it("serializes evidence and versioned action data using the protected multipart endpoint", async () => {
  const post = vi.spyOn(apiClient, "postMultipartWithProgress").mockResolvedValue({ version: 8 });
  await performDesignWorkflowAction({ projectId: "project/a", stageId: "stage:b", expectedVersion: 7, action: "measurement_complete", idempotencyKey: "measurement-confirmed-1", data: {}, note: "Checked on site", file: new File(["sketch"], "sketch.pdf", { type: "application/pdf" }), mediaFiles: [new File(["photo"], "site.jpg", { type: "image/jpeg" }), new File(["video"], "tour.mp4", { type: "video/mp4" })] });
  expect(post.mock.calls[0]![0]).toBe("/projects/project%2Fa/design-workflow/actions");
  const body = post.mock.calls[0]![1];
  expect(body.get("expectedVersion")).toBe("7");
  expect(JSON.parse(body.get("data") as string)).toEqual({});
  expect(body.get("note")).toBe("Checked on site");
  expect((body.get("file") as File).name).toBe("sketch.pdf");
  expect(body.getAll("mediaFiles").map((file) => (file as File).name)).toEqual(["site.jpg", "tour.mp4"]);
});

it.each([false, true])("rejects a retired kickoff request before sending data or evidence (file: %s)", async (withFile) => {
  const post = vi.spyOn(apiClient, "post");
  const upload = vi.spyOn(apiClient, "postMultipartWithProgress");
  await expect(performDesignWorkflowAction({
    projectId: "project-a", stageId: "client-kickoff", expectedVersion: 4,
    action: "client_kickoff_not_required" as Parameters<typeof performDesignWorkflowAction>[0]["action"],
    idempotencyKey: "stale-exemption", note: "Old decision",
    file: withFile ? new File(["Evidence"], "proof.pdf", { type: "application/pdf" }) : undefined
  })).rejects.toThrow("Client Kick off is mandatory");
  expect(post).not.toHaveBeenCalled();
  expect(upload).not.toHaveBeenCalled();
});
