import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { QueryClient, focusManager } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AdminProjectSummary } from "../../api/types";
import { projectClientInvitationKeys, type ProjectClientInvitationStatus as InvitationStatus } from "../../auth/projectClientInvitationsApi";
import { renderWithQuery } from "../../test/render";
import { server } from "../../test/server";
import { AdminProjectInitiationDialog } from "./AdminProjectInitiationDialog";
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

const defaultManager = { id: "pm-default", name: "Arun Project Manager" };
const readyDefault = { version: 1, status: "ready" as const, projectManager: defaultManager };
beforeEach(() => server.use(http.get("/api/v1/admin/project-initiation-defaults", () => HttpResponse.json({ data: readyDefault }))));
afterEach(() => { vi.restoreAllMocks(); focusManager.setFocused(undefined); });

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
  assignmentMode = "estimator",
  canManageDefaults = false
}: {
  onClose?: () => void;
  onCreated?: (project: AdminProjectSummary) => void;
  assignmentMode?: "estimator" | "sales-manager";
  canManageDefaults?: boolean;
} = {}) {
  return {
    onClose,
    onCreated,
    ...renderWithQuery(
      <MemoryRouter>
        <AdminProjectInitiationDialog actorId="test-actor" canManageDefaults={canManageDefaults} onClose={onClose} onCreated={onCreated} assignmentMode={assignmentMode} />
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

async function selectEstimator(user: ReturnType<typeof userEvent.setup>) {
  const combobox = screen.getByRole("combobox", { name: "Sales" });
  await user.click(combobox);
  expect(await screen.findByRole("option", { name: /Ravi Estimator/ })).toBeVisible();
  await user.keyboard("{ArrowDown}{Enter}");
  expect(combobox).toHaveValue("Ravi Estimator");
}

async function fillForm(user: ReturnType<typeof userEvent.setup>, select = true) {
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
  await user.click(screen.getByRole("button", { name: "Next action date" }));
  await user.click(screen.getByRole("button", { name: "Today" }));
  if (select) await selectEstimator(user);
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
    await fillForm(user, false);
    if (assignmentMode === "estimator") {
      await user.click(screen.getByRole("combobox", { name: label }));
      await user.click(await screen.findByRole("option", { name: new RegExp(option.name) }));
    }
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

  it.each(["Native", "Tentative Budget", "Category", "Most Preferred Language", "Languages Known", "Closure Tentative Date"])(
    "guards an edit to %s and becomes clean when it is reverted", async (label) => {
      server.use(http.get("/api/v1/admin/estimators", () => HttpResponse.json(estimatorPage())));
      const user = userEvent.setup();
      const { onClose } = renderDialog();
      const update = async (clear: boolean) => {
        if (label === "Native" || label === "Tentative Budget") {
          const input = screen.getByRole("textbox", { name: label });
          if (clear) await user.clear(input);
          else await user.type(input, "Draft value");
        } else if (label === "Category" || label === "Most Preferred Language") {
          await user.selectOptions(screen.getByRole("combobox", { name: label }), clear ? "" : label === "Category" ? "rental" : "english");
        } else if (label === "Languages Known") {
          await user.click(screen.getByRole("button", { name: label }));
          await user.click(within(screen.getByRole("listbox", { name: "Languages Known" })).getByRole("option", { name: "English" }));
          await user.keyboard("{Escape}");
        } else {
          await user.click(screen.getByRole("button", { name: label }));
          const calendar = screen.getByRole("dialog", { name: "Choose closure tentative date" });
          await user.click(within(calendar).getByRole("button", { name: clear ? "Clear date" : "Today" }));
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
    await fillForm(user, false);
    if (assignmentMode === "estimator") {
      await user.click(screen.getByRole("combobox", { name: label }));
      await user.click(await screen.findByRole("option", { name: new RegExp(option.name) }));
    }
    await user.type(screen.getByRole("textbox", { name: "Native" }), "  Mysuru  ");
    await user.type(screen.getByRole("textbox", { name: "Tentative Budget" }), "  ₹15–20 lakh  ");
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
      nativePlace: "Mysuru", tentativeBudget: "₹15–20 lakh", category: "self_use",
      languagesKnown: ["english", "kannada"], preferredLanguage: "tamil",
      closureTentativeDate: dateOnly, nextAction: "Estimation"
    }));
    if (assignmentMode === "estimator") expect(body).toHaveProperty("estimatorId", option.id);
    else expect(body).not.toHaveProperty("salesManagerId");
    if (assignmentMode === "estimator") expect(body).toHaveProperty("projectManagerDefaultVersion", 1);
    else expect(body).not.toHaveProperty("projectManagerDefaultVersion");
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
    renderDialog();
    await fillForm(user);
    await user.type(screen.getByRole("textbox", { name: "Native" }), "Mysuru");
    await user.type(screen.getByRole("textbox", { name: "Tentative Budget" }), "To be discussed");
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
    for (const name of ["Native", "Tentative Budget"]) expect(screen.getByRole("textbox", { name })).toBeDisabled();
    for (const name of ["Category", "Most Preferred Language"]) expect(screen.getByRole("combobox", { name })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Closure Tentative Date" })).toBeDisabled();
    expect(screen.getByRole("combobox", { name: "Sales" })).toBeDisabled();
    release();
    await waitFor(() => expect(known).toHaveFocus());
    expect(known).toBeEnabled();
    expect(known).toHaveAccessibleDescription("Choose supported languages. 1 language selected");
    expect(known).toHaveTextContent("Hindi");
    expect(screen.getByRole("textbox", { name: "Native" })).toHaveValue("Mysuru");
    expect(screen.getByRole("textbox", { name: "Tentative Budget" })).toHaveValue("To be discussed");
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
      "Property type",
      "Sales"
    ]) {
      expect(within(dialog).getByLabelText(requiredLabel(name))).toBeRequired();
    }
    expect(screen.getByRole("textbox", { name: "Next action" })).toBeDisabled();
    expect(screen.getByRole("textbox", { name: "Next action" })).toHaveValue("Estimation");
    for (const name of ["Native", "Tentative Budget", "Category", "Most Preferred Language"]) {
      expect(within(dialog).getByLabelText(name)).not.toBeRequired();
    }
    expect(screen.getByRole("button", { name: "Languages Known" })).toHaveAccessibleDescription("0 languages selected");
    expect(screen.getByRole("button", { name: "Closure Tentative Date" })).not.toHaveAccessibleDescription("Required");
    expect(screen.getByRole("button", { name: "Next action date" })).toHaveAccessibleDescription("Required");
    expect(screen.queryByLabelText("Next action time")).not.toBeInTheDocument();
    expect(within(screen.getByRole("combobox", { name: "Property type" })).getAllByRole("option").map((option) => option.textContent)).toEqual(["Select property type", "1BHK", "2BHK", "2.5BHK", "3BHK", "3.5BHK", "4BHK", "Villa", "Penthouse", "Studio", "Duplex"]);
    const source = within(dialog).getByRole("combobox", { name: "Source" });
    expect(source).not.toBeRequired();
    expect(source).toHaveValue("");
    expect(within(source).getAllByRole("option").map((option) => option.textContent)).toEqual(sourceOptions);
    expect(source).toHaveAccessibleDescription("How did the client hear about Lisno?");
    expect(screen.queryByRole("textbox", { name: "Other source" })).not.toBeInTheDocument();
    for (const name of ["Location", "Minimum budget", "Maximum budget", "Lead source", "Builder", "Area", "Target handover", "Notes"]) {
      expect(within(dialog).queryByLabelText(name)).not.toBeInTheDocument();
    }
  });

  it.each([
    { assignmentMode: "estimator" as const, label: "Sales", endpoint: "/api/v1/admin/estimators", option: estimator }
  ])("supports $label loading, debounced search, keyboard selection, empty, and retryable error states", async ({ assignmentMode, label, endpoint, option }) => {
    let requestCount = 0;
    let fail = false;
    const searches: string[] = [];
    let releaseInitial!: () => void;
    const initial = new Promise<void>((resolve) => { releaseInitial = resolve; });
    server.use(
      http.get(endpoint, async ({ request }) => {
        requestCount += 1;
        expect(new URL(request.url).searchParams.get("limit")).toBe("20");
        expect(new URL(request.url).searchParams.get("offset")).toBe("0");
        const search = new URL(request.url).searchParams.get("search") ?? "";
        searches.push(search);
        if (requestCount === 1) await initial;
        if (fail) {
          return HttpResponse.json(
            { error: { code: "FAILED", message: "Lookup unavailable." } },
            { status: 503 }
          );
        }
        return HttpResponse.json(estimatorPage(search === "nobody" ? [] : [option]));
      })
    );

    const user = userEvent.setup();
    renderDialog({ assignmentMode });
    const combobox = screen.getByRole("combobox", { name: label });
    await user.click(combobox);
    expect(within(screen.getByRole("dialog", { name: "Initiate project" })).getByRole("status")).toHaveTextContent("Loading options");
    releaseInitial();
    expect(await screen.findByRole("option", { name: new RegExp(option.name) })).toBeVisible();
    await user.keyboard("{ArrowDown}{Enter}");
    expect(combobox).toHaveValue(option.name);

    await user.clear(combobox);
    await user.type(combobox, "nobody");
    await waitFor(() => expect(searches).toContain("nobody"), { timeout: 1200 });
    expect(await screen.findByText("No options found.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Initiate project" })).toBeDisabled();

    fail = true;
    await user.clear(combobox);
    await user.type(combobox, "broken");
    expect(await screen.findByText("Lookup unavailable.", {}, { timeout: 1200 })).toBeVisible();
    expect(screen.getByRole("button", { name: "Initiate project" })).toBeDisabled();

    fail = false;
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("option", { name: new RegExp(option.name) })).toBeVisible();
    expect(requestCount).toBeGreaterThanOrEqual(4);
    expect(searches.filter((search) => search === "nobody")).toHaveLength(1);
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
      projectManagerDefaultVersion: 1,
      clientName: "Asha Shah",
      clientEmail: "asha@example.com",
      clientMobile: "+91 90000 00000",
      projectName: "Asha home",
      propertyType: "3BHK",
      nativePlace: null,
      tentativeBudget: null,
      closureTentativeDate: null,
      category: null,
      languagesKnown: [],
      preferredLanguage: null,
      nextAction: "Estimation",
      nextActionAt: expect.stringMatching(/Z$/),
      estimatorId: "estimator-1"
    });
    expect(body).not.toHaveProperty("source");
    expect(body).not.toHaveProperty("location");
    expect(body).not.toHaveProperty("budgetMin");
    expect(body).not.toHaveProperty("budgetMax");
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    expect(body).toHaveProperty("nextActionAt", today.toISOString());
    release();
    expect(await screen.findByText("The Sales handoff is ready.")).toBeVisible();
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
    await fillForm(user, false);
    if (assignmentMode === "estimator") {
      await user.click(screen.getByRole("combobox", { name: label }));
      await user.click(await screen.findByRole("option", { name: new RegExp(option.name) }));
    }
    const source = screen.getByRole("combobox", { name: "Source" });
    expect(source).not.toBeRequired();
    expect(source).toHaveValue("");
    expect(within(source).getAllByRole("option").map((item) => item.textContent)).toEqual(sourceOptions);
    await user.selectOptions(source, "Existing customer");
    await user.click(screen.getByRole("button", { name: "Initiate project" }));
    await waitFor(() => expect(body).toMatchObject({ source: "Existing customer" }));
    if (assignmentMode === "estimator") expect(body).toHaveProperty("estimatorId", option.id);
    else expect(body).not.toHaveProperty("salesManagerId");
    if (assignmentMode === "estimator") expect(body).toHaveProperty("projectManagerDefaultVersion", 1);
    else expect(body).not.toHaveProperty("projectManagerDefaultVersion");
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
    await fillForm(user, false);
    if (assignmentMode === "estimator") {
      await user.click(screen.getByRole("combobox", { name: label }));
      await user.click(await screen.findByRole("option", { name: new RegExp(option.name) }));
    }
    await user.selectOptions(screen.getByRole("combobox", { name: "Source" }), "Other");
    const customSource = screen.getByRole("textbox", { name: "Other source" });
    expect(customSource).toBeRequired();
    expect(customSource).toHaveAttribute("maxlength", "200");
    await user.type(customSource, "  Resident association newsletter  ");
    await user.click(screen.getByRole("button", { name: "Initiate project" }));
    await waitFor(() => expect(body).toMatchObject({ source: "Resident association newsletter" }));
    expect(body).not.toHaveProperty("otherSource");
    if (assignmentMode === "estimator") expect(body).toHaveProperty("estimatorId", option.id);
    else expect(body).not.toHaveProperty("salesManagerId");
    if (assignmentMode === "estimator") expect(body).toHaveProperty("projectManagerDefaultVersion", 1);
    else expect(body).not.toHaveProperty("projectManagerDefaultVersion");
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
                estimatorId: "Select an active Sales user."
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
    expect(screen.getByRole("combobox", { name: "Sales" })).toHaveValue("Ravi Estimator");
    expect(screen.getByText("Select an active Sales user.")).toBeVisible();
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

    expect(await screen.findByText("The Sales handoff is ready.")).toBeVisible();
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
    await fillForm(user, false);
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

  it.each(["unconfigured", "unavailable", "stale", "failed"])("Sales creation does not depend on a %s default", async status => {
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
    renderDialog({ assignmentMode: "sales-manager" });
    await user.click(screen.getByRole("button", { name: "Initiate project" }));
    expect(write).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Client name" })).toHaveFocus());
    await fillForm(user, false);
    await user.click(screen.getByRole("button", { name: "Initiate project" }));
    await waitFor(() => expect(write).toHaveBeenCalledOnce());
    expect(defaultsLookup).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Retry Project Manager" })).not.toBeInTheDocument();
  });

  it("refreshes a stale default while retaining admin inputs for an explicit retry", async () => {
    let version = 1;
    const requests: Array<Record<string, unknown>> = [];
    server.use(
      http.get("/api/v1/admin/project-initiation-defaults", () => HttpResponse.json({ data: { ...readyDefault, version, projectManager: { id: `pm-${version}`, name: `Project Manager ${version}` } } })),
      http.post("/api/v1/admin/projects", async ({ request }) => {
        requests.push(await request.json() as Record<string, unknown>);
        if (requests.length === 1) {
          version = 2;
          return HttpResponse.json({ error: { code: "PROJECT_INITIATION_DEFAULT_VERSION_CONFLICT", message: "The default Project Manager changed. Refresh and try again." } }, { status: 409 });
        }
        return HttpResponse.json({ data: createdProject }, { status: 201 });
      })
    );
    server.use(http.get("/api/v1/admin/estimators", () => HttpResponse.json(estimatorPage())));
    const user = userEvent.setup();
    const { onCreated } = renderDialog();
    await fillForm(user);
    await user.click(screen.getByRole("button", { name: "Initiate project" }));
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Project Manager (optional)" })).toHaveValue("Project Manager 2"));
    expect(screen.getByRole("textbox", { name: "Project / property name" })).toHaveValue("Asha home");
    expect(onCreated).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Initiate project" }));
    await waitFor(() => expect(onCreated).toHaveBeenCalledOnce());
    expect(requests.map(value => value.projectManagerDefaultVersion)).toEqual([1, 2]);
    expect(requests[1]?.initiationKey).not.toBe(requests[0]?.initiationKey);
  });

  it.each([
    { assignmentMode: "estimator", status: "unconfigured", version: 0 },
    { assignmentMode: "estimator", status: "unavailable", version: 3 },
    { assignmentMode: "sales-manager", status: "unconfigured", version: 0 },
    { assignmentMode: "sales-manager", status: "unavailable", version: 3 }
  ] as const)("initiates unassigned in $assignmentMode mode when the default is $status", async ({ assignmentMode, status, version }) => {
    const write = vi.fn();
    server.use(
      http.get("/api/v1/admin/estimators", () => HttpResponse.json(estimatorPage())),
      http.get("/api/v1/admin/project-initiation-defaults", () => HttpResponse.json({ data: { version, status, projectManager: null } })),
      http.post("/api/v1/admin/projects", async ({ request }) => {
        write(await request.json());
        return HttpResponse.json({ data: createdProject }, { status: 201 });
      })
    );
    server.use(http.get("/api/v1/admin/estimators", () => HttpResponse.json(estimatorPage())));
    const user = userEvent.setup();
    const { onCreated } = renderDialog({ assignmentMode });
    const admin = assignmentMode === "estimator";
    await fillForm(user, admin);
    if (admin) {
      const manager = screen.getByRole("textbox", { name: "Project Manager (optional)" });
      expect(manager).toBeDisabled();
      expect(manager).toHaveValue("Unassigned");
    } else {
      expect(screen.queryByLabelText(/Project Manager/)).not.toBeInTheDocument();
    }
    await user.click(screen.getByRole("button", { name: "Initiate project" }));
    await waitFor(() => expect(onCreated).toHaveBeenCalledOnce());
    expect(write).toHaveBeenCalledOnce();
    const payload = write.mock.calls[0][0];
    if (admin) expect(payload.projectManagerDefaultVersion).toBe(version);
    else expect(payload).not.toHaveProperty("projectManagerDefaultVersion");
    expect(payload).not.toHaveProperty("projectManagerId");
  });

  it("recovers a committed request with its exact payload even after the default becomes unavailable", async () => {
    const requests: Array<Record<string, unknown>> = [];
    server.use(http.post("/api/v1/admin/projects", async ({ request }) => {
      requests.push(await request.json() as Record<string, unknown>);
      return requests.length === 1 ? HttpResponse.json({ error: { code: "UNAVAILABLE", message: "Please retry." } }, { status: 503 }) : HttpResponse.json({ data: createdProject });
    }));
    const user = userEvent.setup();
    const { onCreated } = renderDialog({ assignmentMode: "sales-manager" });
    await fillForm(user, false);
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

  it("blocks a completed form while defaults load and recovers a failed lookup through Retry", async () => {
    let release!: () => void;
    const loading = new Promise<void>(resolve => { release = resolve; });
    let failed = true;
    const write = vi.fn();
    server.use(
      http.get("/api/v1/admin/project-initiation-defaults", async () => {
        await loading;
        return failed ? HttpResponse.json({ error: { code: "FAILED", message: "Unavailable" } }, { status: 503 }) : HttpResponse.json({ data: readyDefault });
      }),
      http.post("/api/v1/admin/projects", () => { write(); return HttpResponse.json({ data: createdProject }); })
    );
    server.use(http.get("/api/v1/admin/estimators", () => HttpResponse.json(estimatorPage())));
    const user = userEvent.setup();
    renderDialog();
    await fillForm(user);
    const form = document.getElementById("admin-project-initiation-form")!;
    expect(screen.getByRole("button", { name: "Initiate project" })).toBeDisabled();
    fireEvent.submit(form);
    expect(write).not.toHaveBeenCalled();
    release();
    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't load the default Project Manager.");
    fireEvent.submit(form);
    expect(write).not.toHaveBeenCalled();
    failed = false;
    await user.click(screen.getByRole("button", { name: "Retry Project Manager" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Initiate project" })).toBeEnabled());
    expect(screen.getByRole("textbox", { name: "Project / property name" })).toHaveValue("Asha home");
    await user.click(screen.getByRole("button", { name: "Initiate project" }));
    await waitFor(() => expect(write).toHaveBeenCalledOnce());
  });

  it("retains form edits while configuring defaults with one active dialog", async () => {
    server.use(
      http.get("/api/v1/admin/estimators", () => HttpResponse.json(estimatorPage())),
      http.get("/api/v1/admin/program-managers", () => HttpResponse.json({ data: { items: [], total: 0, limit: 50, offset: 0 } }))
    );
    const user = userEvent.setup();
    renderDialog({ canManageDefaults: true });
    await user.type(screen.getByRole("textbox", { name: "Project / property name" }), "Retained draft");
    await user.click(screen.getByRole("button", { name: "Project defaults" }));
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(screen.getByRole("dialog", { name: "Project defaults" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(screen.getByRole("textbox", { name: "Project / property name" })).toHaveValue("Retained draft");
    await waitFor(() => expect(screen.getByRole("button", { name: "Project defaults" })).toHaveFocus());
  });
});
