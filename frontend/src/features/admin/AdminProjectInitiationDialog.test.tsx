import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { QueryClient, focusManager } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "../../api/client";
import type { AdminProjectSummary } from "../../api/types";
import { projectClientInvitationKeys, type ProjectClientInvitationStatus as InvitationStatus } from "../../auth/projectClientInvitationsApi";
import { renderWithQuery } from "../../test/render";
import { server } from "../../test/server";
import { AdminProjectInitiationDialog, FLOOR_PLAN_MAX_BYTES } from "./AdminProjectInitiationDialog";
import { uploadLeadFloorPlan } from "../leads/leadFloorPlanApi";
import { leadKeys } from "../leads/leadsApi";
import { dashboardKeys } from "./dashboard/superAdminDashboardApi";

const estimator = {
  id: "estimator-1",
  name: "Ravi Estimator",
  email: "ravi@lisno.example",
  title: "Senior Estimator"
};

const salesManager = {
  id: "sales-manager-2",
  name: "Meera Manager",
  email: "meera@lisno.example",
  title: "Sales Manager"
};

const assignmentFlows = [
  { assignmentMode: "estimator" as const, label: "Sales", endpoint: "/api/v1/admin/estimators", option: estimator },
  { assignmentMode: "sales-manager" as const, label: "Sales Manager", endpoint: "/api/v1/admin/sales-managers", option: salesManager }
];

const sourceOptions = [
  "Select source", "Instagram", "Facebook", "YouTube", "Google Search", "Google Maps", "Website",
  "Existing customer", "Customer referral", "Architect / designer referral", "Builder / broker referral",
  "Walk-in", "Exhibition / event", "Other"
];

vi.mock("../leads/leadFloorPlanApi", () => ({ uploadLeadFloorPlan: vi.fn() }));
const uploadFloorPlan = vi.mocked(uploadLeadFloorPlan);
const savedFloorPlan = { fileName: "plan.pdf", mimeType: "application/pdf" as const, sizeBytes: 2048, uploadedAt: "2026-12-16T06:00:00.000Z" };
const pdf = () => new File([new Uint8Array(2048)], "plan.pdf", { type: "application/pdf" });

const defaultManager = { id: "pm-default", name: "Arun Project Manager" };
const readyDefault = { version: 1, status: "ready" as const, projectManager: defaultManager };
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); uploadFloorPlan.mockReset(); focusManager.setFocused(undefined); });

const createdProject: AdminProjectSummary = {
  id: "project-created",
  name: "Asha home",
  status: "planning",
  location: "Pune",
  client: { name: "Asha Shah", email: "asha@example.com", mobile: "+91 90000 00000" },
  propertyType: "3BHK",
  budgetMin: 800000,
  budgetMax: 1200000,
  estimator: { id: estimator.id, name: estimator.name, email: estimator.email },
  lead: {
    id: "lead-created",
    stage: "new_lead",
    nextAction: "Estimation",
    nextActionAt: "2026-08-25T05:00:00.000Z"
  },
  estimate: null,
  createdAt: "2026-08-23T10:00:00.000Z"
};

function estimatorPage(items = [estimator]) {
  return {
    data: {
      items,
      pagination: { limit: 20, offset: 0, total: items.length, hasMore: false }
    }
  };
}

function requiredLabel(name: string) {
  return new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\*?$`);
}

function renderDialog({
  onClose = vi.fn(),
  onCreated = vi.fn(),
  assignmentMode = "estimator"
}: {
  onClose?: () => void;
  onCreated?: (project: AdminProjectSummary) => void;
  assignmentMode?: "estimator" | "sales-manager";
} = {}) {
  return {
    onClose,
    onCreated,
    ...renderWithQuery(
      <MemoryRouter>
        <AdminProjectInitiationDialog onClose={onClose} onCreated={onCreated} assignmentMode={assignmentMode} />
      </MemoryRouter>
    )
  };
}

it("guards an initiation draft on Cancel and keeps the entered values when editing resumes", async () => {
  server.use(http.get("/api/v1/admin/estimators", () => HttpResponse.json(estimatorPage())));
  const user = userEvent.setup();
  const { onClose } = renderDialog();
  const panel = screen.getByRole("dialog", { name: "Initiate project" });
  await user.type(within(panel).getByLabelText(requiredLabel("Client name")), "Draft client");
  await user.click(within(panel).getByRole("button", { name: "Cancel" }));
  expect(screen.getByRole("alertdialog", { name: "Discard unsaved changes?" })).toBeVisible();
  expect(onClose).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Keep editing" }));
  expect(within(panel).getByLabelText(requiredLabel("Client name"))).toHaveValue("Draft client");
  await user.keyboard("{Escape}");
  await user.click(screen.getByRole("button", { name: "Discard changes" }));
  expect(onClose).toHaveBeenCalledOnce();
});

async function fillForm(user: ReturnType<typeof userEvent.setup>) {
  const fields = {
    "Client name": "Asha Shah",
    "Client email": "asha@example.com",
    Mobile: "+91 90000 00000",
    "Project / property name": "Asha home",
  } as const;
  for (const [name, value] of Object.entries(fields)) {
    await user.type(screen.getByLabelText(requiredLabel(name)), value);
  }
  await user.selectOptions(screen.getByRole("combobox", { name: "Property type" }), "3BHK");
  await user.selectOptions(screen.getByRole("combobox", { name: "Lead temperature" }), "warm");
  await user.selectOptions(screen.getByRole("combobox", { name: "Next action" }), "site_visit");
  await user.click(screen.getByRole("button", { name: "Next action date" }));
  await user.click(screen.getByRole("button", { name: "Today" }));
}

describe("AdminProjectInitiationDialog", () => {
  it.each(assignmentFlows)("confirms existing client access and caches the linked status in the $label flow", async ({ assignmentMode, label, endpoint, option }) => {
    const clientInvitation: InvitationStatus = {
      projectId: createdProject.id, status: "linked", deliveryAvailable: false,
      expectedVersion: 0, expiresAt: null, sentAt: null, acceptedAt: null, availableActions: []
    };
    const setQueryData = vi.spyOn(QueryClient.prototype, "setQueryData");
    server.use(
      http.get(endpoint, () => HttpResponse.json(estimatorPage([option]))),
      http.post("/api/v1/admin/projects", () => HttpResponse.json({ data: { ...createdProject, clientInvitation } }, { status: 201 }))
    );
    const user = userEvent.setup();
    const { onCreated, onClose } = renderDialog({ assignmentMode });
    await fillForm(user);
    await user.click(screen.getByRole("button", { name: "Initiate project" }));
    expect(await screen.findByText("Your project is ready. The existing client already has access; no invitation is needed.")).toBeVisible();
    expect(screen.queryByText("Your project is ready. Check the client invitation status to send or retry the invitation.")).not.toBeInTheDocument();
    expect(setQueryData).toHaveBeenCalledWith(projectClientInvitationKeys.detail(createdProject.id), clientInvitation);
    expect(onCreated).toHaveBeenCalledWith({ ...createdProject, clientInvitation });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("closes an untouched form without treating its default action or empty languages as changes", async () => {
    server.use(http.get("/api/v1/admin/estimators", () => HttpResponse.json(estimatorPage())));
    const user = userEvent.setup();
    const { onClose } = renderDialog();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it.each([
    "Native", "Budget", "Category", "Most Preferred Language", "Languages Known", "Closure Tentative Date",
    "Lead temperature", "Next action", "Site address", "Builder / project", "Carpet area (sq ft)", "Decision makers",
    "Rooms in scope", "Possession / key date"
  ])(
    "guards an edit to %s and becomes clean when it is reverted", async (label) => {
      server.use(http.get("/api/v1/admin/estimators", () => HttpResponse.json(estimatorPage())));
      const user = userEvent.setup();
      const { onClose } = renderDialog();
      const update = async (clear: boolean) => {
        const selections: Record<string, string> = {
          Budget: "20_30l", Category: "rental", "Most Preferred Language": "english", "Lead temperature": "hot", "Next action": "call"
        };
        const lists: Record<string, string> = { "Languages Known": "English", "Rooms in scope": "Kitchen" };
        const calendars: Record<string, string> = {
          "Closure Tentative Date": "Choose closure tentative date", "Possession / key date": "Choose possession / key date"
        };
        if (selections[label]) {
          await user.selectOptions(screen.getByRole("combobox", { name: label }), clear ? "" : selections[label]);
        } else if (lists[label]) {
          await user.click(screen.getByRole("button", { name: label }));
          await user.click(within(screen.getByRole("listbox", { name: label })).getByRole("option", { name: lists[label] }));
          await user.keyboard("{Escape}");
        } else if (calendars[label]) {
          await user.click(screen.getByRole("button", { name: label }));
          const calendar = screen.getByRole("dialog", { name: calendars[label] });
          await user.click(within(calendar).getByRole("button", { name: clear ? "Clear date" : "Today" }));
        } else {
          const input = screen.getByRole("textbox", { name: label });
          if (clear) await user.clear(input);
          else await user.type(input, "1200");
        }
      };
      await update(false);
      await user.click(screen.getByRole("button", { name: "Cancel" }));
      expect(screen.getByRole("alertdialog", { name: "Discard unsaved changes?" })).toBeVisible();
      expect(onClose).not.toHaveBeenCalled();
      await user.click(screen.getByRole("button", { name: "Keep editing" }));
      await update(true);
      await user.click(screen.getByRole("button", { name: "Cancel" }));
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      expect(onClose).toHaveBeenCalledOnce();
    }
  );

  it.each(assignmentFlows)("submits all intake metadata in the $label flow without altering the independent preferred language", async ({ assignmentMode, label, endpoint, option }) => {
    let body: Record<string, unknown> | undefined;
    server.use(
      http.get(endpoint, () => HttpResponse.json(estimatorPage([option]))),
      http.post("/api/v1/admin/projects", async ({ request }) => {
        body = await request.json() as Record<string, unknown>;
        return HttpResponse.json({ data: createdProject }, { status: 201 });
      })
    );
    const user = userEvent.setup();
    renderDialog({ assignmentMode });
    await fillForm(user);
    await user.type(screen.getByRole("textbox", { name: "Native" }), "  Mysuru  ");
    expect(screen.queryByRole("textbox", { name: /Budget/ })).not.toBeInTheDocument();
    const budget = screen.getByRole("combobox", { name: "Budget" });
    expect(budget).not.toBeRequired();
    expect(within(budget).getAllByRole("option").map((item) => item.textContent)).toEqual([
      "Select budget", "Under ₹10 L", "₹10–15 L", "₹15–20 L", "₹20–30 L", "₹30–50 L", "₹50 L–1 Cr", "Above ₹1 Cr"
    ]);
    await user.selectOptions(budget, "₹15–20 L");
    await user.selectOptions(screen.getByRole("combobox", { name: "Category" }), "self_use");
    const preferred = screen.getByRole("combobox", { name: "Most Preferred Language" });
    await user.selectOptions(preferred, "tamil");
    await user.click(screen.getByRole("button", { name: "Languages Known" }));
    const languages = screen.getByRole("listbox", { name: "Languages Known" });
    expect(within(languages).getAllByRole("option")).toHaveLength(23);
    expect(within(preferred).getAllByRole("option").slice(1).map((item) => item.textContent))
      .toEqual(within(languages).getAllByRole("option").map((item) => item.textContent));
    await user.click(within(languages).getByRole("option", { name: "English" }));
    await user.click(within(languages).getByRole("option", { name: "Hindi" }));
    await user.click(within(languages).getByRole("option", { name: "Kannada" }));
    await user.click(within(languages).getByRole("option", { name: "Hindi" }));
    await user.keyboard("{Escape}");
    expect(preferred).toHaveValue("tamil");
    const known = screen.getByRole("button", { name: "Languages Known" });
    expect(known).toHaveFocus();
    expect(known).toHaveTextContent("English, Kannada");
    expect(known).toHaveAccessibleDescription("2 languages selected");
    const nextDate = screen.getByRole("button", { name: "Next action date" }).textContent;
    await user.click(screen.getByRole("button", { name: "Closure Tentative Date" }));
    const calendar = screen.getByRole("dialog", { name: "Choose closure tentative date" });
    await user.click(within(calendar).getByRole("button", { name: "Today" }));
    const today = new Date();
    const dateOnly = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    expect(screen.getByRole("button", { name: "Next action date" }).textContent).toBe(nextDate);
    await user.click(screen.getByRole("button", { name: "Initiate project" }));
    await waitFor(() => expect(body).toMatchObject({
      nativePlace: "Mysuru", budgetBand: "15_20l", category: "self_use",
      languagesKnown: ["english", "kannada"], preferredLanguage: "tamil",
      closureTentativeDate: dateOnly, nextActionType: "site_visit"
    }));
    expect(body).not.toHaveProperty("tentativeBudget");
    expect(body).not.toHaveProperty("nextAction");
    expect(body).not.toHaveProperty("estimatorId");
    expect(body).not.toHaveProperty("salesManagerId");
    expect(body).not.toHaveProperty("projectManagerDefaultVersion");
  });

  it("preserves new values after a failed request and focuses the invalid language picker", async () => {
    let release!: () => void;
    const pending = new Promise<void>((resolve) => { release = resolve; });
    server.use(
      http.get("/api/v1/admin/estimators", () => HttpResponse.json(estimatorPage())),
      http.post("/api/v1/admin/projects", async () => {
        await pending;
        return HttpResponse.json({ error: { code: "VALIDATION_ERROR", message: "Review languages.", fields: { languagesKnown: "Choose supported languages." } } }, { status: 400 });
      })
    );
    const user = userEvent.setup();
    renderDialog({ assignmentMode: "sales-manager" });
    await fillForm(user);
    await user.type(screen.getByRole("textbox", { name: "Native" }), "Mysuru");
    await user.selectOptions(screen.getByRole("combobox", { name: "Budget" }), "30_50l");
    await user.selectOptions(screen.getByRole("combobox", { name: "Category" }), "rental");
    await user.selectOptions(screen.getByRole("combobox", { name: "Most Preferred Language" }), "english");
    const known = screen.getByRole("button", { name: "Languages Known" });
    await user.click(known);
    await user.click(within(screen.getByRole("listbox", { name: "Languages Known" })).getByRole("option", { name: "Hindi" }));
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Closure Tentative Date" }));
    await user.click(screen.getByRole("button", { name: "Today" }));
    const closureText = screen.getByRole("button", { name: "Closure Tentative Date" }).textContent;
    const submit = screen.getByRole("button", { name: "Initiate project" });
    await waitFor(() => expect(submit).toBeEnabled());
    fireEvent.click(submit);
    await waitFor(() => expect(known).toBeDisabled());
    for (const name of ["Native", "Site address", "Builder / project", "Carpet area (sq ft)", "Decision makers"]) expect(screen.getByRole("textbox", { name })).toBeDisabled();
    for (const name of ["Category", "Most Preferred Language", "Budget", "Lead temperature", "Next action"]) expect(screen.getByRole("combobox", { name })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Rooms in scope" })).toBeDisabled();
    expect(screen.getByLabelText("Floor plan")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Closure Tentative Date" })).toBeDisabled();
    expect(screen.queryByRole("combobox", { name: "Sales" })).not.toBeInTheDocument();
    release();
    await waitFor(() => expect(known).toHaveFocus());
    expect(known).toBeEnabled();
    expect(known).toHaveAccessibleDescription("Choose supported languages. 1 language selected");
    expect(known).toHaveTextContent("Hindi");
    expect(screen.getByRole("textbox", { name: "Native" })).toHaveValue("Mysuru");
    expect(screen.getByRole("combobox", { name: "Budget" })).toHaveValue("30_50l");
    expect(screen.getByRole("combobox", { name: "Category" })).toHaveValue("rental");
    expect(screen.getByRole("combobox", { name: "Most Preferred Language" })).toHaveValue("english");
    expect(screen.getByRole("button", { name: "Closure Tentative Date" }).textContent).toBe(closureText);
    await user.click(known);
    await user.click(within(screen.getByRole("listbox", { name: "Languages Known" })).getByRole("option", { name: "English" }));
    expect(known).not.toHaveAttribute("aria-invalid");
  });

  it("reuses its initiation key after an uncertain response and navigates after invitation delivery failure", async () => {
    const requests: Array<Record<string, unknown>> = [];
    const clientInvitation = {
      projectId: createdProject.id, status: "delivery_failed", deliveryAvailable: true,
      expectedVersion: 1, expiresAt: null, sentAt: null, acceptedAt: null,
      availableActions: ["resend", "revoke"]
    };
    server.use(
      http.get("/api/v1/admin/estimators", () => HttpResponse.json(estimatorPage())),
      http.post("/api/v1/admin/projects", async ({ request }) => {
        requests.push(await request.json() as Record<string, unknown>);
        if (requests.length === 1) return HttpResponse.json({ error: { code: "UNAVAILABLE", message: "Please retry." } }, { status: 503 });
        return HttpResponse.json({ data: { ...createdProject, clientInvitation } }, { status: 201 });
      })
    );
    const onCreated = vi.fn();
    const onClose = vi.fn();
    const user = userEvent.setup();
    renderDialog({ onCreated, onClose });
    await fillForm(user);
    await user.click(screen.getByRole("button", { name: "Initiate project" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Please retry.");
    expect(onCreated).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Retry initiation" }));
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith({ ...createdProject, clientInvitation }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(requests).toHaveLength(2);
    expect(requests[0]?.initiationKey).toEqual(expect.stringMatching(/^[A-Za-z0-9_-]{8,128}$/));
    expect(requests[1]?.initiationKey).toBe(requests[0]?.initiationKey);
    expect(await screen.findByText("Your project is ready. Check the client invitation status to send or retry the invitation.")).toBeVisible();
  });

  it("renders exactly the approved required controls and excludes unsupported Lead fields", async () => {
    server.use(
      http.get("/api/v1/admin/estimators", () => HttpResponse.json(estimatorPage()))
    );
    renderDialog();
    const dialog = screen.getByRole("dialog", { name: "Initiate project" });
    expect(dialog).toHaveAccessibleDescription(/The six-stage design workflow is included\./);
    for (const name of [
      "Client name",
      "Client email",
      "Mobile",
      "Project / property name",
      "Property type"
    ]) {
      expect(within(dialog).getByLabelText(requiredLabel(name))).toBeRequired();
    }
    expect(screen.queryByRole("textbox", { name: "Next action" })).not.toBeInTheDocument();
    for (const [name, placeholder, options] of [
      ["Next action", "Select next action", ["Call", "Site visit", "Design meeting"]],
      ["Lead temperature", "Select lead temperature", ["Hot", "Warm", "Cold"]]
    ] as const) {
      const select = within(dialog).getByRole("combobox", { name });
      expect(select).toBeRequired();
      expect(select).toBeEnabled();
      expect(select).toHaveValue("");
      expect(within(select).getAllByRole("option").map((option) => option.textContent)).toEqual([placeholder, ...options]);
    }
    for (const name of ["Native", "Budget", "Category", "Most Preferred Language"]) {
      expect(within(dialog).getByLabelText(name)).not.toBeRequired();
    }
    expect(within(dialog).queryByLabelText("Tentative Budget")).not.toBeInTheDocument();
    expect(within(dialog).queryByLabelText("Referred by")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Languages Known" })).toHaveAccessibleDescription("0 languages selected");
    expect(screen.getByRole("button", { name: "Closure Tentative Date" })).not.toHaveAccessibleDescription("Required");
    expect(screen.getByRole("button", { name: "Next action date" })).toHaveAccessibleDescription(/^Required Today to \d{2} [A-Z][a-z]{2} \d{4}\.$/);
    expect(screen.queryByLabelText("Next action time")).not.toBeInTheDocument();
    expect(within(screen.getByRole("combobox", { name: "Property type" })).getAllByRole("option").map((option) => option.textContent)).toEqual(["Select property type", "1BHK", "2BHK", "2.5BHK", "3BHK", "3.5BHK", "4BHK", "Villa", "Penthouse", "Studio", "Duplex"]);
    const source = within(dialog).getByRole("combobox", { name: "Source" });
    expect(source).not.toBeRequired();
    expect(source).toHaveValue("");
    expect(within(source).getAllByRole("option").map((option) => option.textContent)).toEqual(sourceOptions);
    expect(source).toHaveAccessibleDescription("How did the client hear about Lisno?");
    expect(screen.queryByRole("textbox", { name: "Other source" })).not.toBeInTheDocument();
    for (const name of ["Location", "Minimum budget", "Maximum budget", "Lead source", "Target handover", "Notes"]) {
      expect(within(dialog).queryByLabelText(name)).not.toBeInTheDocument();
    }
  });

  it.each([
    { role: "Admin", assignmentMode: "estimator" as const },
    { role: "Super Admin", assignmentMode: "estimator" as const },
    { role: "Sales", assignmentMode: "sales-manager" as const }
  ])("creates in the $role mode without Sales or manager controls, lookups or assignment payload", async ({ assignmentMode }) => {
    const lookup = vi.fn();
    const write = vi.fn();
    server.use(
      http.get("/api/v1/admin/estimators", () => { lookup(); return HttpResponse.error(); }),
      http.get("/api/v1/admin/sales-managers", () => { lookup(); return HttpResponse.error(); }),
      http.get("/api/v1/admin/project-initiation-defaults", () => { lookup(); return HttpResponse.error(); }),
      http.post("/api/v1/admin/projects", async ({ request }) => {
        write(await request.json());
        return HttpResponse.json({ data: { ...createdProject, estimator: null } }, { status: 201 });
      })
    );
    const user = userEvent.setup();
    const { onCreated } = renderDialog({ assignmentMode });
    await waitFor(() => expect(screen.getByRole("button", { name: "Initiate project" })).toBeEnabled());
    expect(screen.queryByRole("combobox", { name: "Sales" })).not.toBeInTheDocument();
    expect(screen.queryByText(/until a Sales user is selected/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Project Manager/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Project defaults" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Assigned automatically from project defaults/)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Initiate project" }));
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Client name" })).toHaveFocus());
    expect(write).not.toHaveBeenCalled();
    await fillForm(user);
    const panel = screen.getByRole("dialog", { name: "Initiate project" });
    expect((await axe.run(panel, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Initiate project" }));
    await waitFor(() => expect(onCreated).toHaveBeenCalledOnce());
    expect(write.mock.calls[0][0]).not.toHaveProperty("estimatorId");
    expect(write.mock.calls[0][0]).not.toHaveProperty("salesManagerId");
    expect(write.mock.calls[0][0]).not.toHaveProperty("projectManagerDefaultVersion");
    expect(lookup).not.toHaveBeenCalled();
    if (assignmentMode === "estimator") expect(screen.getByText("Your project is ready. Sales is unassigned.")).toBeVisible();
  });

  it("submits one exact strict payload and disables duplicate activation", async () => {
    let body: unknown;
    let requests = 0;
    let release!: () => void;
    const pending = new Promise<void>((resolve) => { release = resolve; });
    server.use(
      http.get("/api/v1/admin/estimators", () => HttpResponse.json(estimatorPage())),
      http.post("/api/v1/admin/projects", async ({ request }) => {
        requests += 1;
        body = await request.json();
        await pending;
        return HttpResponse.json({ data: createdProject }, { status: 201 });
      })
    );

    const user = userEvent.setup();
    renderDialog();
    await fillForm(user);
    expect(screen.getByRole("combobox", { name: "Source" })).toHaveValue("");
    const submit = screen.getByRole("button", { name: "Initiate project" });
    fireEvent.click(submit);
    fireEvent.click(submit);

    await waitFor(() => expect(requests).toBe(1));
    expect(submit).toBeDisabled();
    expect(submit).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("combobox", { name: "Source" })).toBeDisabled();
    expect(body).toEqual({
      initiationKey: expect.any(String),
      clientName: "Asha Shah",
      clientEmail: "asha@example.com",
      clientMobile: "+91 90000 00000",
      projectName: "Asha home",
      propertyType: "3BHK",
      nativePlace: null,
      closureTentativeDate: null,
      category: null,
      languagesKnown: [],
      preferredLanguage: null,
      siteAddress: null,
      builder: null,
      areaSqft: null,
      possessionDate: null,
      roomsInScope: [],
      decisionMakers: null,
      referredByName: null,
      leadTemperature: "warm",
      budgetBand: null,
      nextActionType: "site_visit",
      nextActionAt: expect.stringMatching(/Z$/)
    });
    expect(body).not.toHaveProperty("nextAction");
    expect(body).not.toHaveProperty("tentativeBudget");
    expect(body).not.toHaveProperty("source");
    expect(body).not.toHaveProperty("location");
    expect(body).not.toHaveProperty("budgetMin");
    expect(body).not.toHaveProperty("budgetMax");
    // The chosen calendar day is sent as the start of that day in India, whatever the browser's zone.
    const today = new Date();
    const chosenDay = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    expect(body).toHaveProperty("nextActionAt", new Date(`${chosenDay}T00:00:00+05:30`).toISOString());
    release();
    expect(await screen.findByText("Your project is ready. Sales is unassigned.")).toBeVisible();
  });

  it("captures a confirmed project city separately from the address", async () => {
    let body: Record<string, unknown> | undefined;
    server.use(
      http.get("/api/v1/admin/estimators", () => HttpResponse.json(estimatorPage())),
      http.post("/api/v1/admin/projects", async ({ request }) => {
        body = await request.json() as Record<string, unknown>;
        return HttpResponse.json({ data: createdProject }, { status: 201 });
      })
    );
    const user = userEvent.setup();
    renderDialog();
    await fillForm(user);
    const city = screen.getByRole("textbox", { name: "Project city" });
    expect(city).not.toBeRequired();
    await user.type(city, "  Pune  ");
    await user.click(screen.getByRole("button", { name: "Initiate project" }));
    await waitFor(() => expect(body).toMatchObject({ cityName: "Pune" }));
  });

  it.each(assignmentFlows)("saves a preset Source in the $label assignment flow", async ({ assignmentMode, label, endpoint, option }) => {
    let body: Record<string, unknown> | undefined;
    server.use(
      http.get(endpoint, () => HttpResponse.json(estimatorPage([option]))),
      http.post("/api/v1/admin/projects", async ({ request }) => {
        body = await request.json() as Record<string, unknown>;
        return HttpResponse.json({ data: createdProject }, { status: 201 });
      })
    );
    const user = userEvent.setup();
    renderDialog({ assignmentMode });
    await fillForm(user);
    const source = screen.getByRole("combobox", { name: "Source" });
    expect(source).not.toBeRequired();
    expect(source).toHaveValue("");
    expect(within(source).getAllByRole("option").map((item) => item.textContent)).toEqual(sourceOptions);
    await user.selectOptions(source, "Existing customer");
    await user.click(screen.getByRole("button", { name: "Initiate project" }));
    await waitFor(() => expect(body).toMatchObject({ source: "Existing customer" }));
    expect(body).not.toHaveProperty("estimatorId");
    expect(body).not.toHaveProperty("salesManagerId");
    expect(body).not.toHaveProperty("projectManagerDefaultVersion");
  });

  it.each(assignmentFlows)("saves trimmed Other source text in the $label assignment flow", async ({ assignmentMode, label, endpoint, option }) => {
    let body: Record<string, unknown> | undefined;
    server.use(
      http.get(endpoint, () => HttpResponse.json(estimatorPage([option]))),
      http.post("/api/v1/admin/projects", async ({ request }) => {
        body = await request.json() as Record<string, unknown>;
        return HttpResponse.json({ data: createdProject }, { status: 201 });
      })
    );
    const user = userEvent.setup();
    renderDialog({ assignmentMode });
    await fillForm(user);
    await user.selectOptions(screen.getByRole("combobox", { name: "Source" }), "Other");
    const customSource = screen.getByRole("textbox", { name: "Other source" });
    expect(customSource).toBeRequired();
    expect(customSource).toHaveAttribute("maxlength", "200");
    await user.type(customSource, "  Resident association newsletter  ");
    await user.click(screen.getByRole("button", { name: "Initiate project" }));
    await waitFor(() => expect(body).toMatchObject({ source: "Resident association newsletter" }));
    expect(body).not.toHaveProperty("otherSource");
    expect(body).not.toHaveProperty("estimatorId");
    expect(body).not.toHaveProperty("salesManagerId");
    expect(body).not.toHaveProperty("projectManagerDefaultVersion");
  });

  it.each([
    { description: "empty", value: "", error: "Other source is required." },
    { description: "whitespace-only", value: "   ", error: "Other source is required." },
    { description: "overlong", value: "x".repeat(201), error: "Source must be 200 characters or fewer." }
  ])("rejects $description Other source before requesting and focuses its associated error", async ({ value, error }) => {
    let requests = 0;
    server.use(
      http.get("/api/v1/admin/estimators", () => HttpResponse.json(estimatorPage())),
      http.post("/api/v1/admin/projects", () => {
        requests += 1;
        return HttpResponse.json({ data: createdProject }, { status: 201 });
      })
    );
    const user = userEvent.setup();
    renderDialog();
    await fillForm(user);
    await user.selectOptions(screen.getByRole("combobox", { name: "Source" }), "Other");
    const customSource = screen.getByRole("textbox", { name: "Other source" });
    fireEvent.change(customSource, { target: { value } });
    await user.click(screen.getByRole("button", { name: "Initiate project" }));
    await waitFor(() => expect(customSource).toHaveFocus());
    expect(customSource).toHaveAccessibleDescription(error);
    expect(customSource).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("combobox", { name: "Source" })).not.toHaveAttribute("aria-invalid", "true");
    expect(requests).toBe(0);
    await user.clear(customSource);
    await user.type(customSource, "Community newsletter");
    expect(customSource).not.toHaveAttribute("aria-invalid", "true");
    expect(screen.queryByText(error)).not.toBeInTheDocument();
    const submitButton = screen.getByRole("button", { name: "Initiate project" });
    await waitFor(() => expect(submitButton).toBeEnabled());
    await user.click(submitButton);
    await waitFor(() => expect(requests).toBe(1));
  });

  it.each([
    { description: "preset selection", initial: "Instagram", useCustom: false, switchToPreset: true },
    { description: "custom text correction", initial: "Other", useCustom: true, switchToPreset: false },
    { description: "custom-to-preset selection", initial: "Other", useCustom: true, switchToPreset: true }
  ])("retains Source, focuses the active control, and clears server feedback on $description", async ({ initial, useCustom, switchToPreset }) => {
    let requests = 0;
    let body: Record<string, unknown> | undefined;
    const onCreated = vi.fn();
    server.use(
      http.get("/api/v1/admin/estimators", () => HttpResponse.json(estimatorPage())),
      http.post("/api/v1/admin/projects", async ({ request }) => {
        requests += 1;
        body = await request.json() as Record<string, unknown>;
        return requests === 1
          ? HttpResponse.json({ error: { code: "VALIDATION_ERROR", message: "Request validation failed.", fields: { source: "Enter a valid source." } } }, { status: 400 })
          : HttpResponse.json({ data: createdProject }, { status: 201 });
      })
    );
    const user = userEvent.setup();
    renderDialog({ onCreated });
    await fillForm(user);
    const source = screen.getByRole("combobox", { name: "Source" });
    await user.selectOptions(source, initial);
    const activeControl = useCustom ? screen.getByRole("textbox", { name: "Other source" }) : source;
    if (useCustom) await user.type(activeControl, "Local newspaper");
    await user.click(screen.getByRole("button", { name: "Initiate project" }));
    await waitFor(() => expect(activeControl).toHaveAccessibleDescription(/Enter a valid source/));
    await waitFor(() => expect(activeControl).toHaveFocus());
    expect(activeControl).toHaveValue(useCustom ? "Local newspaper" : initial);
    expect(activeControl).toHaveAttribute("aria-invalid", "true");
    if (switchToPreset) {
      await user.selectOptions(source, "Customer referral");
    } else {
      await user.clear(activeControl);
      await user.type(activeControl, "Resident association");
    }
    expect(screen.queryByText("Enter a valid source.")).not.toBeInTheDocument();
    expect(source).not.toHaveAttribute("aria-invalid", "true");
    await user.click(screen.getByRole("button", { name: "Initiate project" }));
    await waitFor(() => expect(onCreated).toHaveBeenCalledOnce());
    expect(requests).toBe(2);
    expect(body).toMatchObject({ source: switchToPreset ? "Customer referral" : "Resident association" });
  });

  it.each(["Google Maps", ""])("retains a custom draft but submits only the final Source selection %j", async (selection) => {
    let body: Record<string, unknown> | undefined;
    server.use(
      http.get("/api/v1/admin/estimators", () => HttpResponse.json(estimatorPage())),
      http.post("/api/v1/admin/projects", async ({ request }) => {
        body = await request.json() as Record<string, unknown>;
        return HttpResponse.json({ data: createdProject }, { status: 201 });
      })
    );
    const user = userEvent.setup();
    renderDialog();
    await fillForm(user);
    const source = screen.getByRole("combobox", { name: "Source" });
    await user.selectOptions(source, "Other");
    await user.type(screen.getByRole("textbox", { name: "Other source" }), "Community newsletter");
    await user.selectOptions(source, "Instagram");
    expect(screen.queryByRole("textbox", { name: "Other source" })).not.toBeInTheDocument();
    await user.selectOptions(source, "Other");
    expect(screen.getByRole("textbox", { name: "Other source" })).toHaveValue("Community newsletter");
    await user.selectOptions(source, selection);
    expect(screen.queryByRole("textbox", { name: "Other source" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Initiate project" }));
    await waitFor(() => expect(body).toBeDefined());
    if (selection) expect(body).toHaveProperty("source", selection);
    else expect(body).not.toHaveProperty("source");
    expect(body).not.toHaveProperty("otherSource");
  });

  it("guards an otherwise empty form when only a preset Source was selected", async () => {
    server.use(http.get("/api/v1/admin/estimators", () => HttpResponse.json(estimatorPage())));
    const user = userEvent.setup();
    const { onClose } = renderDialog();
    await user.selectOptions(screen.getByRole("combobox", { name: "Source" }), "Facebook");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("alertdialog", { name: "Discard unsaved changes?" })).toBeVisible();
    expect(onClose).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Keep editing" }));
    expect(screen.getByRole("combobox", { name: "Source" })).toHaveValue("Facebook");
  });

  it("guards a hidden custom-source draft after Source is cleared", async () => {
    server.use(http.get("/api/v1/admin/estimators", () => HttpResponse.json(estimatorPage())));
    const user = userEvent.setup();
    const { onClose } = renderDialog();
    const source = screen.getByRole("combobox", { name: "Source" });
    await user.selectOptions(source, "Other");
    await user.type(screen.getByRole("textbox", { name: "Other source" }), "Community newsletter");
    await user.selectOptions(source, "");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("alertdialog", { name: "Discard unsaved changes?" })).toBeVisible();
    expect(onClose).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Keep editing" }));
    expect(source).toHaveValue("");
    await user.selectOptions(source, "Other");
    expect(screen.getByRole("textbox", { name: "Other source" })).toHaveValue("Community newsletter");
  });

  it("disables both visible source controls and blocks duplicate submission while Other is pending", async () => {
    let requests = 0;
    let release!: () => void;
    const pending = new Promise<void>((resolve) => { release = resolve; });
    const onCreated = vi.fn();
    server.use(
      http.get("/api/v1/admin/estimators", () => HttpResponse.json(estimatorPage())),
      http.post("/api/v1/admin/projects", async () => {
        requests += 1;
        await pending;
        return HttpResponse.json({ data: createdProject }, { status: 201 });
      })
    );
    const user = userEvent.setup();
    renderDialog({ onCreated });
    await fillForm(user);
    const source = screen.getByRole("combobox", { name: "Source" });
    await user.selectOptions(source, "Other");
    const customSource = screen.getByRole("textbox", { name: "Other source" });
    await user.type(customSource, "Local newspaper");
    const submit = screen.getByRole("button", { name: "Initiate project" });
    fireEvent.click(submit);
    fireEvent.click(submit);
    await waitFor(() => expect(requests).toBe(1));
    expect(source).toBeDisabled();
    expect(customSource).toBeDisabled();
    expect(submit).toBeDisabled();
    expect(submit).toHaveAttribute("aria-busy", "true");
    release();
    await waitFor(() => expect(onCreated).toHaveBeenCalledOnce());
  });

  it("retains every value, renders field feedback, and focuses the first server-invalid control", async () => {
    const invalidate = vi.spyOn(QueryClient.prototype, "invalidateQueries");
    server.use(
      http.get("/api/v1/admin/estimators", () => HttpResponse.json(estimatorPage())),
      http.post("/api/v1/admin/projects", () =>
        HttpResponse.json(
          {
            error: {
              code: "VALIDATION_ERROR",
              message: "Request validation failed.",
              fields: {
                clientEmail: "This email belongs to an internal account.",
                propertyType: "Choose a supported property type."
              }
            }
          },
          { status: 400 }
        )
      )
    );

    const user = userEvent.setup();
    renderDialog();
    await fillForm(user);
    await user.click(screen.getByRole("button", { name: "Initiate project" }));

    const email = await screen.findByRole("textbox", { name: "Client email" });
    expect(email).toHaveFocus();
    expect(email).toHaveValue("asha@example.com");
    expect(email).toHaveAccessibleDescription("This email belongs to an internal account.");
    expect(screen.queryByRole("combobox", { name: "Sales" })).not.toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Property type" })).toHaveAccessibleDescription("Choose a supported property type.");
    expect(screen.getByRole("textbox", { name: "Project / property name" })).toHaveValue("Asha home");
    expect(invalidate).not.toHaveBeenCalledWith({ queryKey: dashboardKeys.all });
  });

  it("invalidates project queries, announces success, closes, and returns the created project", async () => {
    server.use(
      http.get("/api/v1/admin/estimators", () => HttpResponse.json(estimatorPage())),
      http.post("/api/v1/admin/projects", () =>
        HttpResponse.json({ data: createdProject }, { status: 201 })
      )
    );
    const invalidate = vi.spyOn(QueryClient.prototype, "invalidateQueries");
    const onClose = vi.fn();
    const onCreated = vi.fn();
    const user = userEvent.setup();
    renderDialog({ onClose, onCreated });
    await fillForm(user);
    await user.click(screen.getByRole("button", { name: "Initiate project" }));

    expect(await screen.findByText("Your project is ready. Sales is unassigned.")).toBeVisible();
    await waitFor(() => {
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ["admin-projects"] });
      expect(invalidate).toHaveBeenCalledWith({ queryKey: dashboardKeys.all });
      expect(invalidate).toHaveBeenCalledWith({ queryKey: leadKeys.all });
      expect(onClose).toHaveBeenCalledOnce();
      expect(onCreated).toHaveBeenCalledWith(createdProject);
    });
  });
  it("creates for Sales without displaying, requesting or submitting a Project Manager", async () => {
    const managerLookup = vi.fn();
    const defaultsLookup = vi.fn();
    let body: Record<string, unknown> | undefined;
    const onCreated = vi.fn();
    server.use(
      http.get("/api/v1/admin/project-initiation-defaults", () => { defaultsLookup(); return HttpResponse.json({ data: readyDefault }); }),
      http.get("/api/v1/admin/sales-managers", () => { managerLookup(); return HttpResponse.json(estimatorPage([salesManager])); }),
      http.post("/api/v1/admin/projects", async ({ request }) => {
        body = await request.json() as Record<string, unknown>;
        return HttpResponse.json({ data: createdProject }, { status: 201 });
      })
    );
    const user = userEvent.setup();
    renderDialog({ assignmentMode: "sales-manager", onCreated });
    expect(screen.queryByRole("textbox", { name: "Project Manager" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Project defaults" })).not.toBeInTheDocument();
    expect((await axe.run(document.body, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
    expect(screen.queryByRole("combobox", { name: "Sales Manager" })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Sales" })).not.toBeInTheDocument();
    await fillForm(user);
    await user.click(screen.getByRole("button", { name: "Initiate project" }));
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith(createdProject));
    expect(body).toMatchObject({ projectName: "Asha home" });
    expect(body).not.toHaveProperty("projectManagerDefaultVersion");
    expect(body).not.toHaveProperty("salesManagerId");
    expect(body).not.toHaveProperty("estimatorId");
    expect(body).not.toHaveProperty("projectManagerId");
    expect(managerLookup).not.toHaveBeenCalled();
    expect(defaultsLookup).not.toHaveBeenCalled();
  });

  it.each((["estimator", "sales-manager"] as const).flatMap(assignmentMode =>
    ["ready", "unconfigured", "unavailable", "stale", "failed"].map(status => ({ assignmentMode, status }))
  ))("$assignmentMode creation does not depend on a $status default", async ({ assignmentMode, status }) => {
    const defaultsLookup = vi.fn();
    const write = vi.fn();
    server.use(
      http.get("/api/v1/admin/project-initiation-defaults", () => {
        defaultsLookup();
        return status === "failed" ? HttpResponse.error() : HttpResponse.json({ data: {
          version: 99, status: status === "stale" ? "ready" : status,
          projectManager: status === "stale" ? defaultManager : null
        } });
      }),
      http.post("/api/v1/admin/projects", () => { write(); return HttpResponse.json({ data: createdProject }); })
    );
    const user = userEvent.setup();
    renderDialog({ assignmentMode });
    await user.click(screen.getByRole("button", { name: "Initiate project" }));
    expect(write).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Client name" })).toHaveFocus());
    await fillForm(user);
    await user.click(screen.getByRole("button", { name: "Initiate project" }));
    await waitFor(() => expect(write).toHaveBeenCalledOnce());
    expect(defaultsLookup).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Retry Project Manager" })).not.toBeInTheDocument();
  });

  it.each(["estimator", "sales-manager"] as const)("recovers a committed %s request with its exact payload even after the default becomes unavailable", async (assignmentMode) => {
    const requests: Array<Record<string, unknown>> = [];
    server.use(http.post("/api/v1/admin/projects", async ({ request }) => {
      requests.push(await request.json() as Record<string, unknown>);
      return requests.length === 1 ? HttpResponse.json({ error: { code: "UNAVAILABLE", message: "Please retry." } }, { status: 503 }) : HttpResponse.json({ data: createdProject });
    }));
    const user = userEvent.setup();
    const { onCreated } = renderDialog({ assignmentMode });
    await fillForm(user);
    await user.click(screen.getByRole("button", { name: "Initiate project" }));
    const retry = await screen.findByRole("button", { name: "Retry initiation" });
    const defaultRefresh = vi.fn();
    server.use(http.get("/api/v1/admin/project-initiation-defaults", () => { defaultRefresh(); return HttpResponse.json({ data: { version: 2, status: "unavailable", projectManager: null } }); }));
    focusManager.setFocused(false);
    focusManager.setFocused(true);
    expect(screen.queryByRole("textbox", { name: "Project Manager" })).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Project / property name" })).toBeDisabled();
    await user.click(retry);
    await waitFor(() => expect(onCreated).toHaveBeenCalledOnce());
    expect(requests[1]).toEqual(requests[0]);
    expect(requests[0]).not.toHaveProperty("projectManagerDefaultVersion");
    expect(defaultRefresh).not.toHaveBeenCalled();
  });

  it("keeps an untouched Sales form pristine", async () => {
    const user = userEvent.setup();
    const { onClose } = renderDialog({ assignmentMode: "sales-manager" });
    expect(screen.queryByRole("textbox", { name: "Project Manager" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  describe("site and scope, temperature, budget and next action", () => {
    const panel = () => screen.getByRole("dialog", { name: "Initiate project" });
    const captureCreation = (response: () => Response = () => HttpResponse.json({ data: createdProject }, { status: 201 })) => {
      const requests: Array<Record<string, unknown>> = [];
      server.use(http.post("/api/v1/admin/projects", async ({ request }) => {
        requests.push(await request.json() as Record<string, unknown>);
        return response();
      }));
      return requests;
    };

    it("groups the site and scope inputs in order with their names, limits and optional state", () => {
      renderDialog({ assignmentMode: "sales-manager" });
      const group = within(panel()).getByRole("group", { name: "Site and scope" });
      expect(within(group).getByRole("heading", { name: "Site and scope", level: 3 })).toBeVisible();
      expect(Array.from(group.querySelectorAll("label")).map((label) => label.textContent)).toEqual([
        "Site address", "Builder / project", "Carpet area (sq ft)", "Possession / key date", "Rooms in scope", "Floor plan", "Decision makers"
      ]);
      for (const [name, max] of [["Site address", "300"], ["Builder / project", "200"], ["Decision makers", "300"]] as const) {
        const input = within(group).getByRole("textbox", { name });
        expect(input).toHaveAttribute("maxlength", max);
        expect(input).not.toBeRequired();
      }
      expect(within(group).getByRole("textbox", { name: "Decision makers" })).toHaveAttribute("placeholder", "e.g. Mr Rao (owner), Mrs Rao");
      const area = within(group).getByRole("textbox", { name: "Carpet area (sq ft)" });
      expect(area).toHaveAttribute("inputmode", "numeric");
      expect(area).toHaveAccessibleDescription("Whole number, 100 to 50,000.");
      expect(within(group).getByRole("button", { name: "Possession / key date" })).not.toHaveAccessibleDescription(/Required/);
      expect(within(group).getByRole("button", { name: "Rooms in scope" })).toHaveAccessibleDescription("0 rooms selected");
      const file = within(group).getByLabelText("Floor plan");
      expect(file).toHaveAttribute("type", "file");
      expect(file).toHaveAttribute("accept", ".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png");
      expect(file).not.toHaveAttribute("multiple");
      expect(file).toHaveAccessibleDescription("One PDF, JPG or PNG file, up to 25 MB.");
      // Temperature belongs with the required property fields, ahead of the optional group.
      const temperature = within(panel()).getByRole("combobox", { name: "Lead temperature" });
      expect(group).not.toContainElement(temperature);
      expect(temperature.compareDocumentPosition(group) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(within(panel()).getByRole("combobox", { name: "Property type" }).compareDocumentPosition(group) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it("submits every site and scope value trimmed, with rooms in list order", async () => {
      const requests = captureCreation();
      const user = userEvent.setup();
      const { onCreated } = renderDialog();
      await fillForm(user);
      await user.type(screen.getByRole("textbox", { name: "Site address" }), "  A-1204, Lake Towers{Enter}Hebbal  ");
      await user.type(screen.getByRole("textbox", { name: "Builder / project" }), "  Prestige Lakeside  ");
      await user.type(screen.getByRole("textbox", { name: "Carpet area (sq ft)" }), " 1450 ");
      await user.click(screen.getByRole("button", { name: "Possession / key date" }));
      await user.click(within(screen.getByRole("dialog", { name: "Choose possession / key date" })).getByRole("button", { name: "Today" }));
      const rooms = screen.getByRole("button", { name: "Rooms in scope" });
      await user.click(rooms);
      const list = screen.getByRole("listbox", { name: "Rooms in scope" });
      expect(within(list).getAllByRole("option").map((option) => option.textContent)).toEqual([
        "Full home", "Living room", "Dining", "Kitchen", "Master bedroom", "Bedroom 2", "Bedroom 3", "Kids room",
        "Guest room", "Study", "Pooja", "Bathrooms", "Balcony / utility", "Foyer"
      ]);
      await user.click(within(list).getByRole("option", { name: "Pooja" }));
      await user.click(within(list).getByRole("option", { name: "Kitchen" }));
      await user.click(within(list).getByRole("option", { name: "Foyer" }));
      await user.click(within(list).getByRole("option", { name: "Foyer" }));
      await user.keyboard("{Escape}");
      expect(rooms).toHaveTextContent("Kitchen, Pooja");
      expect(rooms).toHaveAccessibleDescription("2 rooms selected");
      await user.type(screen.getByRole("textbox", { name: "Decision makers" }), " Mr Rao (owner), Mrs Rao ");
      await user.selectOptions(screen.getByRole("combobox", { name: "Lead temperature" }), "Hot");
      await user.selectOptions(screen.getByRole("combobox", { name: "Next action" }), "Design meeting");
      await user.click(screen.getByRole("button", { name: "Initiate project" }));
      await waitFor(() => expect(onCreated).toHaveBeenCalledOnce());
      const today = new Date();
      expect(requests).toHaveLength(1);
      expect(requests[0]).toMatchObject({
        siteAddress: "A-1204, Lake Towers\nHebbal", builder: "Prestige Lakeside", areaSqft: 1450,
        possessionDate: `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`,
        roomsInScope: ["kitchen", "pooja"], decisionMakers: "Mr Rao (owner), Mrs Rao", referredByName: null,
        leadTemperature: "hot", nextActionType: "design_meeting"
      });
      expect(uploadFloorPlan).not.toHaveBeenCalled();
    });

    it.each(sourceOptions.slice(1))("shows Referred by for source %s only when it is a referral", async (source) => {
      const referral = ["Existing customer", "Customer referral", "Architect / designer referral", "Builder / broker referral"].includes(source);
      const user = userEvent.setup();
      renderDialog();
      await user.selectOptions(screen.getByRole("combobox", { name: "Source" }), source);
      const referredBy = screen.queryByRole("textbox", { name: "Referred by" });
      if (!referral) {
        expect(referredBy).not.toBeInTheDocument();
        return;
      }
      expect(referredBy).toBeVisible();
      expect(referredBy).not.toBeRequired();
      expect(referredBy).toHaveAttribute("maxlength", "120");
      expect(screen.getByRole("combobox", { name: "Source" }).compareDocumentPosition(referredBy!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(referredBy!.compareDocumentPosition(screen.getByRole("combobox", { name: "Next action" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it("sends the referrer for a referral source and drops it when the source stops being a referral", async () => {
      const requests = captureCreation();
      const user = userEvent.setup();
      const { onCreated } = renderDialog();
      await fillForm(user);
      const source = screen.getByRole("combobox", { name: "Source" });
      await user.selectOptions(source, "Customer referral");
      await user.type(screen.getByRole("textbox", { name: "Referred by" }), "  Kiran Rao  ");
      await user.selectOptions(source, "Builder / broker referral");
      expect(screen.getByRole("textbox", { name: "Referred by" })).toHaveValue("  Kiran Rao  ");
      await user.selectOptions(source, "Instagram");
      expect(screen.queryByRole("textbox", { name: "Referred by" })).not.toBeInTheDocument();
      await user.selectOptions(source, "Existing customer");
      expect(screen.getByRole("textbox", { name: "Referred by" })).toHaveValue("");
      await user.type(screen.getByRole("textbox", { name: "Referred by" }), " Meena Iyer ");
      await user.click(screen.getByRole("button", { name: "Initiate project" }));
      await waitFor(() => expect(onCreated).toHaveBeenCalledOnce());
      expect(requests[0]).toMatchObject({ source: "Existing customer", referredByName: "Meena Iyer" });
    });

    it("requires a lead temperature and a next action before requesting", async () => {
      const requests = captureCreation();
      const user = userEvent.setup();
      renderDialog();
      await fillForm(user);
      const temperature = screen.getByRole("combobox", { name: "Lead temperature" });
      const nextAction = screen.getByRole("combobox", { name: "Next action" });
      await user.selectOptions(temperature, "");
      await user.selectOptions(nextAction, "");
      await user.click(screen.getByRole("button", { name: "Initiate project" }));
      await waitFor(() => expect(temperature).toHaveFocus());
      expect(temperature).toHaveAttribute("aria-invalid", "true");
      expect(temperature).toHaveAccessibleDescription("Lead temperature is required.");
      expect(nextAction).toHaveAttribute("aria-invalid", "true");
      expect(nextAction).toHaveAccessibleDescription("Next action is required.");
      expect(requests).toHaveLength(0);
      await user.selectOptions(temperature, "cold");
      expect(temperature).not.toHaveAttribute("aria-invalid");
      await user.click(screen.getByRole("button", { name: "Initiate project" }));
      await waitFor(() => expect(nextAction).toHaveFocus());
      expect(requests).toHaveLength(0);
    });

    it.each([
      { value: "99", error: "Carpet area must be between 100 and 50,000 sq ft." },
      { value: "50001", error: "Carpet area must be between 100 and 50,000 sq ft." },
      { value: "1200.5", error: "Carpet area must be a whole number." },
      { value: "-500", error: "Carpet area must be a whole number." },
      { value: "about 1200", error: "Carpet area must be a whole number." }
    ])("rejects carpet area $value before requesting", async ({ value, error }) => {
      const requests = captureCreation();
      const user = userEvent.setup();
      renderDialog();
      await fillForm(user);
      const area = screen.getByRole("textbox", { name: "Carpet area (sq ft)" });
      await user.type(area, value);
      await user.click(screen.getByRole("button", { name: "Initiate project" }));
      await waitFor(() => expect(area).toHaveFocus());
      expect(area).toHaveAttribute("aria-invalid", "true");
      expect(area).toHaveAccessibleDescription(`Whole number, 100 to 50,000. ${error}`);
      expect(requests).toHaveLength(0);
    });

    it.each(["100", "50000"])("accepts the carpet area boundary %s as a number", async (value) => {
      const requests = captureCreation();
      const user = userEvent.setup();
      const { onCreated } = renderDialog();
      await fillForm(user);
      await user.type(screen.getByRole("textbox", { name: "Carpet area (sq ft)" }), value);
      await user.click(screen.getByRole("button", { name: "Initiate project" }));
      await waitFor(() => expect(onCreated).toHaveBeenCalledOnce());
      expect(requests[0]).toHaveProperty("areaSqft", Number(value));
    });

    it("rejects over-length text that bypasses the input limit", async () => {
      const requests = captureCreation();
      const user = userEvent.setup();
      renderDialog();
      await fillForm(user);
      await user.selectOptions(screen.getByRole("combobox", { name: "Source" }), "Customer referral");
      const limits = [["Site address", 300], ["Builder / project", 200], ["Decision makers", 300], ["Referred by", 120]] as const;
      for (const [name, max] of limits) fireEvent.change(screen.getByRole("textbox", { name }), { target: { value: "x".repeat(max + 1) } });
      await user.click(screen.getByRole("button", { name: "Initiate project" }));
      await waitFor(() => expect(screen.getByRole("textbox", { name: "Site address" })).toHaveFocus());
      for (const [name, max] of limits) {
        expect(screen.getByRole("textbox", { name })).toHaveAccessibleDescription(`${name} must be ${max} characters or fewer.`);
      }
      expect(requests).toHaveLength(0);
    });

    it("limits the next action date to today through seven days ahead in India time", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-12-10T06:30:00.000Z"));
      const requests = captureCreation();
      const user = userEvent.setup();
      renderDialog();
      await fillForm(user);
      const trigger = screen.getByRole("button", { name: "Next action date" });
      expect(trigger).toHaveAccessibleDescription("Required Today to 17 Dec 2026.");
      await user.click(trigger);
      const calendar = screen.getByRole("dialog", { name: "Choose next action date" });
      const day = (date: string) => calendar.querySelector<HTMLButtonElement>(`[data-date="${date}"]`)!;
      for (const date of ["2026-12-09", "2026-12-18"]) {
        expect(day(date)).toHaveAttribute("aria-disabled", "true");
        await user.click(day(date));
        expect(trigger).toHaveTextContent("10 December 2026");
      }
      expect(day("2026-12-10")).not.toHaveAttribute("aria-disabled");
      await user.click(day("2026-12-17"));
      expect(trigger).toHaveTextContent("17 December 2026");
      // The possession date is not a next action: it accepts any day.
      await user.click(screen.getByRole("button", { name: "Possession / key date" }));
      const possession = screen.getByRole("dialog", { name: "Choose possession / key date" });
      expect(possession.querySelector("[aria-disabled]")).toBeNull();
      await user.keyboard("{Escape}");

      // A panel left open until the chosen day has passed must not submit a stale date.
      vi.setSystemTime(new Date("2026-12-18T06:30:00.000Z"));
      await user.click(screen.getByRole("button", { name: "Initiate project" }));
      await waitFor(() => expect(trigger).toHaveFocus());
      expect(trigger).toHaveAttribute("aria-invalid", "true");
      expect(trigger).toHaveAccessibleDescription(/Next action date must be between today and 25 Dec 2026\.$/);
      expect(requests).toHaveLength(0);
    });

    it("shows server field errors on the matching new inputs and focuses the first in visual order", async () => {
      captureCreation(() => HttpResponse.json({ error: { code: "VALIDATION_ERROR", message: "Request validation failed.", fields: {
        nextActionAt: "Choose a date within 7 days.",
        nextActionType: "Choose a next action.",
        budgetBand: "Choose a budget band.",
        roomsInScope: "Choose each room once.",
        areaSqft: "Carpet area must be 100 to 50,000.",
        builder: "Builder is too long.",
        siteAddress: "Site address is too long.",
        possessionDate: "Enter a valid date.",
        decisionMakers: "Decision makers is too long.",
        referredByName: "Referred by is too long.",
        leadTemperature: "Choose a temperature."
      } } }, { status: 400 }));
      const user = userEvent.setup();
      const { onCreated } = renderDialog();
      await fillForm(user);
      await user.selectOptions(screen.getByRole("combobox", { name: "Source" }), "Architect / designer referral");
      await user.click(screen.getByRole("button", { name: "Initiate project" }));
      expect(await within(panel()).findByRole("alert")).toHaveTextContent("Request validation failed.");
      await waitFor(() => expect(screen.getByRole("combobox", { name: "Lead temperature" })).toHaveFocus());
      for (const [role, name, message] of [
        ["combobox", "Lead temperature", "Choose a temperature."],
        ["textbox", "Site address", "Site address is too long."],
        ["textbox", "Builder / project", "Builder is too long."],
        ["textbox", "Carpet area (sq ft)", "Carpet area must be 100 to 50,000."],
        ["button", "Possession / key date", "Enter a valid date."],
        ["button", "Rooms in scope", "Choose each room once."],
        ["textbox", "Decision makers", "Decision makers is too long."],
        ["combobox", "Budget", "Choose a budget band."],
        ["textbox", "Referred by", "Referred by is too long."],
        ["combobox", "Next action", "Choose a next action."],
        ["button", "Next action date", "Choose a date within 7 days."]
      ] as const) {
        const control = screen.getByRole(role, { name });
        expect(control).toHaveAttribute("aria-invalid", "true");
        expect(control).toHaveAccessibleDescription(expect.stringContaining(message));
      }
      expect(onCreated).not.toHaveBeenCalled();
      await user.selectOptions(screen.getByRole("combobox", { name: "Next action" }), "call");
      expect(screen.getByRole("combobox", { name: "Next action" })).not.toHaveAttribute("aria-invalid");
    });

    it("shows a chosen floor plan with its size and removes it again", async () => {
      const user = userEvent.setup();
      const { onClose } = renderDialog({ assignmentMode: "sales-manager" });
      const input = screen.getByLabelText("Floor plan") as HTMLInputElement;
      await user.upload(input, pdf());
      expect(screen.getByText("plan.pdf")).toBeVisible();
      expect(screen.getByText("2 KB")).toBeVisible();
      expect(input).toHaveAccessibleDescription("One PDF, JPG or PNG file, up to 25 MB. plan.pdf 2 KB");
      // A chosen file is unsaved work.
      await user.click(screen.getByRole("button", { name: "Cancel" }));
      expect(screen.getByRole("alertdialog", { name: "Discard unsaved changes?" })).toBeVisible();
      await user.click(screen.getByRole("button", { name: "Keep editing" }));
      const remove = screen.getByRole("button", { name: "Remove floor plan" });
      expect(remove).toHaveTextContent("Remove");
      remove.focus();
      await user.keyboard("{Enter}");
      expect(screen.queryByText("plan.pdf")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Remove floor plan" })).not.toBeInTheDocument();
      expect(input.files).toHaveLength(0);
      expect(input).toHaveFocus();
      await user.click(screen.getByRole("button", { name: "Cancel" }));
      expect(onClose).toHaveBeenCalledOnce();
    });

    it.each([
      { description: "an unsupported extension", file: () => new File(["x"], "plan.docx", { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }), error: "Floor plan must be a PDF, JPG or PNG file." },
      { description: "a supported extension with another content type", file: () => new File(["x"], "plan.pdf", { type: "image/gif" }), error: "Floor plan must be a PDF, JPG or PNG file." },
      { description: "an empty file", file: () => new File([], "plan.png", { type: "image/png" }), error: "Floor plan file is empty." },
      { description: "a file over the limit", file: () => Object.defineProperty(new File(["x"], "plan.jpg", { type: "image/jpeg" }), "size", { value: FLOOR_PLAN_MAX_BYTES + 1 }), error: "Floor plan must be 25 MB or smaller." }
    ])("rejects $description before upload and never sends it", async ({ file, error }) => {
      const requests = captureCreation();
      const user = userEvent.setup({ applyAccept: false });
      const { onCreated } = renderDialog({ assignmentMode: "sales-manager" });
      await fillForm(user);
      const input = screen.getByLabelText("Floor plan") as HTMLInputElement;
      await user.upload(input, file());
      expect(input).toHaveAttribute("aria-invalid", "true");
      expect(input).toHaveAccessibleDescription(`One PDF, JPG or PNG file, up to 25 MB. ${error}`);
      expect(screen.queryByRole("button", { name: "Remove floor plan" })).not.toBeInTheDocument();
      // The message stays until another file is chosen, and blocks nothing once it is.
      await user.click(screen.getByRole("button", { name: "Initiate project" }));
      await waitFor(() => expect(input).toHaveFocus());
      expect(requests).toHaveLength(0);
      uploadFloorPlan.mockResolvedValue(savedFloorPlan);
      await user.upload(input, new File([new Uint8Array(3 * 1024 * 1024)], "Plan.JPEG", { type: "image/jpeg" }));
      expect(input).not.toHaveAttribute("aria-invalid");
      expect(screen.getByText("3.0 MB")).toBeVisible();
      await user.click(screen.getByRole("button", { name: "Initiate project" }));
      await waitFor(() => expect(onCreated).toHaveBeenCalledOnce());
      expect(uploadFloorPlan).toHaveBeenCalledOnce();
    });

    it.each(["estimator"] as const)("offers no floor plan in the Admin and Super Admin (%s) mode and never uploads", async (assignmentMode) => {
      const requests = captureCreation();
      const user = userEvent.setup();
      const { onCreated, onClose } = renderDialog({ assignmentMode });
      const group = within(panel()).getByRole("group", { name: "Site and scope" });
      expect(Array.from(group.querySelectorAll("label")).map((label) => label.textContent)).toEqual([
        "Site address", "Builder / project", "Carpet area (sq ft)", "Possession / key date", "Rooms in scope", "Decision makers"
      ]);
      expect(within(panel()).queryByLabelText("Floor plan")).not.toBeInTheDocument();
      expect(panel().querySelector('input[type="file"]')).toBeNull();
      expect(within(panel()).queryByText(/PDF, JPG or PNG/)).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Remove floor plan" })).not.toBeInTheDocument();
      // An untouched Admin form is still clean: nothing about the hidden picker counts as a draft.
      await user.click(screen.getByRole("button", { name: "Cancel" }));
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      expect(onClose).toHaveBeenCalledOnce();
      await fillForm(user);
      await user.click(screen.getByRole("button", { name: "Initiate project" }));
      await waitFor(() => expect(onCreated).toHaveBeenCalledWith(createdProject));
      expect(requests).toHaveLength(1);
      expect(requests[0]).not.toHaveProperty("floorPlan");
      expect(uploadFloorPlan).not.toHaveBeenCalled();
      expect(screen.queryByRole("button", { name: "Retry upload" })).not.toBeInTheDocument();
      expect(screen.getByText("Your project is ready. Sales is unassigned.")).toBeVisible();
    });

    it("uploads the floor plan to the created lead after creation, then finishes", async () => {
      const invalidate = vi.spyOn(QueryClient.prototype, "invalidateQueries");
      const order: string[] = [];
      const requests = captureCreation(() => { order.push("create"); return HttpResponse.json({ data: createdProject }, { status: 201 }); });
      let release!: () => void;
      uploadFloorPlan.mockImplementation(() => { order.push("upload"); return new Promise((resolve) => { release = () => resolve(savedFloorPlan); }); });
      const user = userEvent.setup();
      const { onCreated, onClose } = renderDialog({ assignmentMode: "sales-manager" });
      await fillForm(user);
      const file = pdf();
      await user.upload(screen.getByLabelText("Floor plan"), file);
      await user.click(screen.getByRole("button", { name: "Initiate project" }));
      expect(await within(panel()).findByRole("status")).toHaveTextContent("The project was created. Uploading floor plan…");
      expect(order).toEqual(["create", "upload"]);
      expect(uploadFloorPlan).toHaveBeenCalledWith("lead-created", file);
      expect(requests[0]).not.toHaveProperty("floorPlan");
      expect(onCreated).not.toHaveBeenCalled();
      expect(screen.getByRole("textbox", { name: "Client name" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Close" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Retry upload" })).toHaveAttribute("aria-busy", "true");
      const beforeUpload = invalidate.mock.calls.filter(([filters]) => filters?.queryKey === leadKeys.all).length;
      expect(beforeUpload).toBe(1);
      release();
      await waitFor(() => expect(onCreated).toHaveBeenCalledWith(createdProject));
      expect(onClose).toHaveBeenCalledOnce();
      expect(invalidate.mock.calls.filter(([filters]) => filters?.queryKey === leadKeys.all)).toHaveLength(2);
      expect(invalidate.mock.calls.filter(([filters]) => (filters?.queryKey as readonly unknown[])?.[0] === "admin-projects")).toHaveLength(2);
      expect(requests).toHaveLength(1);
      expect(uploadFloorPlan).toHaveBeenCalledOnce();
      expect(screen.getByText("Your lead is ready. Super Admin can assign its Project Manager.")).toBeVisible();
    });

    it("keeps the panel open when the upload fails and retries only the upload", async () => {
      const requests = captureCreation();
      uploadFloorPlan
        .mockRejectedValueOnce(new ApiError(400, "VALIDATION_ERROR", "The file content does not match a PDF."))
        .mockRejectedValueOnce(new Error("offline"))
        .mockResolvedValueOnce(savedFloorPlan);
      const user = userEvent.setup();
      const { onCreated, onClose } = renderDialog({ assignmentMode: "sales-manager" });
      await fillForm(user);
      const file = pdf();
      await user.upload(screen.getByLabelText("Floor plan"), file);
      await user.click(screen.getByRole("button", { name: "Initiate project" }));
      const alert = await within(panel()).findByRole("alert");
      expect(alert).toHaveTextContent("The project was created, but the floor plan was not saved. The file content does not match a PDF. Retry the upload, or close to continue without the floor plan.");
      const retry = screen.getByRole("button", { name: "Retry upload" });
      await waitFor(() => expect(retry).toHaveFocus());
      expect(onCreated).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
      expect(screen.queryByRole("button", { name: /Initiate project|Retry initiation|Cancel/ })).not.toBeInTheDocument();
      for (const name of ["Client name", "Site address", "Carpet area (sq ft)"]) expect(screen.getByRole("textbox", { name })).toBeDisabled();
      for (const name of ["Lead temperature", "Next action", "Budget", "Source"]) expect(screen.getByRole("combobox", { name })).toBeDisabled();
      expect(screen.getByLabelText("Floor plan")).toBeDisabled();
      expect(screen.getByRole("button", { name: "Remove floor plan" })).toBeDisabled();
      expect((await axe.run(panel(), { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
      // Submitting the locked form by any route must not create a second project.
      fireEvent.submit(document.getElementById("admin-project-initiation-form")!);

      await user.keyboard("{Enter}");
      await waitFor(() => expect(uploadFloorPlan).toHaveBeenCalledTimes(2));
      expect(await within(panel()).findByRole("alert")).toHaveTextContent("The project was created, but the floor plan was not saved. The floor plan could not be uploaded.");
      await user.click(screen.getByRole("button", { name: "Retry upload" }));
      await waitFor(() => expect(onCreated).toHaveBeenCalledWith(createdProject));
      expect(onCreated).toHaveBeenCalledOnce();
      expect(onClose).toHaveBeenCalledOnce();
      expect(uploadFloorPlan).toHaveBeenCalledTimes(3);
      for (const call of uploadFloorPlan.mock.calls) expect(call).toEqual(["lead-created", file]);
      expect(requests).toHaveLength(1);
    });

    it.each(["Close", "Escape"])("finishes as a created project without a floor plan on %s after a failed upload", async (how) => {
      const requests = captureCreation();
      uploadFloorPlan.mockRejectedValue(new ApiError(400, "VALIDATION_ERROR", "Unsupported file."));
      const user = userEvent.setup();
      const { onCreated, onClose } = renderDialog({ assignmentMode: "sales-manager" });
      await fillForm(user);
      await user.upload(screen.getByLabelText("Floor plan"), pdf());
      await user.click(screen.getByRole("button", { name: "Initiate project" }));
      await within(panel()).findByRole("alert");
      await waitFor(() => expect(screen.getByRole("button", { name: "Retry upload" })).toHaveFocus());
      if (how === "Close") await user.click(screen.getByRole("button", { name: "Close" }));
      else await user.keyboard("{Escape}");
      await waitFor(() => expect(onCreated).toHaveBeenCalledWith(createdProject));
      expect(onClose).toHaveBeenCalledOnce();
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      expect(screen.getByText("Your lead is ready. Super Admin can assign its Project Manager. The floor plan was not saved.")).toBeVisible();
      expect(uploadFloorPlan).toHaveBeenCalledOnce();
      expect(requests).toHaveLength(1);
    });

    it("recovers an uncertain creation with the same key and then uploads the floor plan once", async () => {
      const requests: Array<Record<string, unknown>> = [];
      server.use(http.post("/api/v1/admin/projects", async ({ request }) => {
        requests.push(await request.json() as Record<string, unknown>);
        return requests.length === 1
          ? HttpResponse.json({ error: { code: "UNAVAILABLE", message: "Please retry." } }, { status: 503 })
          : HttpResponse.json({ data: createdProject }, { status: 201 });
      }));
      uploadFloorPlan.mockResolvedValue(savedFloorPlan);
      const user = userEvent.setup();
      const { onCreated } = renderDialog({ assignmentMode: "sales-manager" });
      await fillForm(user);
      const file = pdf();
      await user.upload(screen.getByLabelText("Floor plan"), file);
      await user.click(screen.getByRole("button", { name: "Initiate project" }));
      await user.click(await screen.findByRole("button", { name: "Retry initiation" }));
      await waitFor(() => expect(onCreated).toHaveBeenCalledOnce());
      expect(uploadFloorPlan).toHaveBeenCalledTimes(1);
      expect(uploadFloorPlan).toHaveBeenCalledWith("lead-created", file);
      expect(requests).toHaveLength(2);
      expect(requests[1]).toEqual(requests[0]);
    });

    it("operates the new controls from the keyboard with no accessibility violations", async () => {
      const requests = captureCreation();
      const user = userEvent.setup();
      const { onCreated } = renderDialog({ assignmentMode: "sales-manager" });
      await fillForm(user);
      const temperature = screen.getByRole("combobox", { name: "Lead temperature" });
      temperature.focus();
      await user.keyboard("{Tab}");
      expect(screen.getByRole("textbox", { name: "Site address" })).toHaveFocus();
      await user.keyboard("Lake Towers{Tab}Prestige{Tab}900{Tab}");
      expect(screen.getByRole("button", { name: "Possession / key date" })).toHaveFocus();
      await user.keyboard("{Tab}");
      const rooms = screen.getByRole("button", { name: "Rooms in scope" });
      expect(rooms).toHaveFocus();
      await user.keyboard("{Enter}");
      const list = screen.getByRole("listbox", { name: "Rooms in scope" });
      expect(list).toHaveAttribute("aria-multiselectable", "true");
      expect(within(list).getByRole("option", { name: "Full home" })).toHaveFocus();
      await user.keyboard("{ArrowDown}{Enter}{End}{Enter}");
      expect(within(list).getByRole("option", { name: "Living room" })).toHaveAttribute("aria-selected", "true");
      expect(within(list).getByRole("option", { name: "Foyer" })).toHaveAttribute("aria-selected", "true");
      expect((await axe.run(panel(), { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
      await user.keyboard("{Escape}");
      expect(rooms).toHaveFocus();
      expect(screen.getByRole("dialog", { name: "Initiate project" })).toBeVisible();
      await user.keyboard("{Tab}");
      expect(screen.getByLabelText("Floor plan")).toHaveFocus();
      await user.keyboard("{Tab}");
      expect(screen.getByRole("textbox", { name: "Decision makers" })).toHaveFocus();
      await user.keyboard("{Tab}");
      expect(screen.getByRole("combobox", { name: "Budget" })).toHaveFocus();
      expect((await axe.run(panel(), { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
      await user.click(screen.getByRole("button", { name: "Initiate project" }));
      await waitFor(() => expect(onCreated).toHaveBeenCalledOnce());
      expect(requests[0]).toMatchObject({ siteAddress: "Lake Towers", builder: "Prestige", areaSqft: 900, roomsInScope: ["living_room", "foyer"] });
    });
  });

});
