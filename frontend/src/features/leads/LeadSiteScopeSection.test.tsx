import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";

import { tokenStorage } from "../../api/client";
import type { Lead } from "../../api/types";
import { LeadSiteScopeSection } from "./LeadSiteScopeSection";
import { LEAD_FLOOR_PLAN_MAX_BYTES } from "./leadSiteScopePresentation";
import { getLead, leadKeys } from "./leadsApi";

const LEAD_URL = "/api/v1/leads/lead-cedar";
const FLOOR_PLAN_URL = `${LEAD_URL}/floor-plan`;
const storedPlan = { fileName: "cedar-loft-plan.pdf", mimeType: "application/pdf" as const, sizeBytes: 2_516_582, uploadedAt: "2026-12-16T06:00:00.000Z" };

function makeLead(overrides: Partial<Lead> = {}): Lead {
  return {
    id: "lead-cedar", projectId: null, ownerId: "sales-1", clientName: "Cedar Homes", projectName: "Cedar Loft",
    clientEmail: "cedar@example.com", clientMobile: "9000000002", stage: "contacted", propertyType: "2BHK", location: "Mysuru",
    budgetMin: null, budgetMax: null, nextAction: "Site visit", nextActionAt: "2026-12-18T18:30:00.000Z",
    source: "Customer referral", builder: null, areaSqft: null, targetHandoverAt: null, notes: null, latestActivityAt: null,
    createdAt: "2026-12-10T09:00:00.000Z", updatedAt: "2026-12-10T09:00:00.000Z",
    stageEnteredAt: "2026-12-10T09:00:00.000Z", lostReason: null, competitorName: null, nextActionSource: "initiation",
    ...overrides
  };
}
const fullLead = () => makeLead({
  siteAddress: "Flat 402, Lake View Residency, Baner", builder: "Lake View Residency", areaSqft: 1450, possessionDate: "2027-03-31",
  roomsInScope: ["living_room", "kitchen", "master_bedroom"], decisionMakers: "Mr Rao (owner), Mrs Rao", referredByName: "Anita Desai",
  leadTemperature: "hot", budgetBand: "15_20l", floorPlan: storedPlan
});
/** A lead saved before any of these values existed: the properties are simply absent. */
const olderLead = () => makeLead({ source: "Website" });

const owner = { canEdit: true, canViewFloorPlan: true, canManageFloorPlan: true };
const readOnly = { canEdit: false, canViewFloorPlan: false, canManageFloorPlan: false };
type Access = typeof owner;
type Respond = (request: { payload?: Record<string, unknown>; file?: File }) => Response | undefined | Promise<Response | undefined>;

function Harness({ access }: { access: Access }) {
  const lead = useQuery({ queryKey: leadKeys.detail("lead-cedar"), queryFn: () => getLead("lead-cedar") });
  return lead.data ? <main><h1>Lead</h1><LeadSiteScopeSection lead={lead.data} {...access} /></main> : <p>Loading lead…</p>;
}

async function setup({ lead = fullLead(), access = owner, patch, put, remove, applyAccept = true }: {
  lead?: Lead; access?: Access; patch?: Respond; put?: Respond; remove?: Respond; applyAccept?: boolean;
} = {}) {
  tokenStorage.set("sales-token");
  const current = { ...lead };
  const requests: Array<{ method: string; url: string; payload?: Record<string, unknown>; file?: File }> = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    if (url === LEAD_URL && method === "GET") { requests.push({ method, url }); return Response.json({ data: { ...current } }); }
    if (url === LEAD_URL && method === "PATCH") {
      const payload = JSON.parse(String(init?.body)) as Record<string, unknown>;
      requests.push({ method, url, payload });
      const custom = await patch?.({ payload });
      if (custom) return custom;
      Object.assign(current, payload);
      return Response.json({ data: { ...current } });
    }
    if (url === FLOOR_PLAN_URL && method === "PUT") {
      const file = (init?.body as FormData).get("file") as File;
      requests.push({ method, url, file });
      const custom = await put?.({ file });
      if (custom) return custom;
      current.floorPlan = { fileName: file.name, mimeType: file.type as typeof storedPlan.mimeType, sizeBytes: file.size, uploadedAt: "2026-12-17T06:00:00.000Z" };
      return Response.json({ data: { floorPlan: current.floorPlan } });
    }
    if (url === FLOOR_PLAN_URL && method === "DELETE") {
      requests.push({ method, url });
      const custom = await remove?.({});
      if (custom) return custom;
      current.floorPlan = null;
      return Response.json({ data: { floorPlan: null } });
    }
    if (url === FLOOR_PLAN_URL && method === "GET") {
      requests.push({ method, url });
      return new Response(new Blob(["%PDF-1.7"], { type: "application/pdf" }), { headers: { "Content-Disposition": 'attachment; filename="cedar-loft-plan.pdf"' } });
    }
    throw new Error(`Unhandled request: ${method} ${url}`);
  });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(queryClient, "invalidateQueries");
  const view = render(<QueryClientProvider client={queryClient}><Harness access={access} /></QueryClientProvider>);
  const section = await screen.findByRole("region", { name: "Site and scope" });
  const writes = () => requests.filter(({ method }) => method !== "GET");
  return { requests, writes, invalidate, view, section, user: userEvent.setup({ applyAccept }) };
}

const value = (section: HTMLElement, label: string) => within(section).getByText(label, { selector: "dt" }).nextElementSibling as HTMLElement;
const fieldError = (status: number, fields: Record<string, string>) =>
  Response.json({ error: { code: "VALIDATION_ERROR", message: "Check the highlighted fields.", fields } }, { status });
const serverError = () => Response.json({ error: { code: "INTERNAL_ERROR", message: "Unexpected failure." } }, { status: 500 });
const pdf = (name = "new-plan.pdf", size = 4) => {
  const file = new File(["%PDF"], name, { type: "application/pdf" });
  if (size !== 4) Object.defineProperty(file, "size", { value: size });
  return file;
};
async function openEdit(section: HTMLElement, user: ReturnType<typeof userEvent.setup>) {
  await user.click(within(section).getByRole("button", { name: "Edit site and scope" }));
  return screen.findByRole("dialog", { name: "Edit site and scope" });
}

afterEach(() => { vi.restoreAllMocks(); });

describe("Lead site and scope: read view", () => {
  it("shows every captured value with labels, formatted area and date, and the floor plan", async () => {
    const { section, view, writes } = await setup();
    for (const [label, text] of [
      ["Site address", "Flat 402, Lake View Residency, Baner"], ["Builder / project", "Lake View Residency"],
      ["Carpet area", "1,450 sq ft"], ["Possession / key date", "31 Mar 2027"],
      ["Rooms in scope", "Living room, Kitchen, Master bedroom"], ["Decision makers", "Mr Rao (owner), Mrs Rao"],
      ["Referred by", "Anita Desai"], ["Lead temperature", "Hot"], ["Budget", "₹15–20 L"]
    ] as const) expect(value(section, label)).toHaveTextContent(text);
    expect(within(section).getByText("31 Mar 2027")).toHaveAttribute("datetime", "2027-03-31");
    expect(value(section, "Floor plan")).toHaveTextContent("cedar-loft-plan.pdf 2.4 MB");
    expect(section).not.toHaveTextContent(/living_room|15_20l|Not captured/);
    expect(writes()).toEqual([]);
    expect((await axe.run(view.container, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
  });

  it("shows “Not captured” throughout for a lead saved before these values existed", async () => {
    const { section } = await setup({ lead: olderLead() });
    expect(within(section).getAllByText("Not captured")).toHaveLength(10);
    expect(section).not.toHaveTextContent(/₹|undefined|null|NaN|Invalid/);
    expect(within(section).queryByRole("button", { name: "View floor plan" })).not.toBeInTheDocument();
    expect(within(section).queryByRole("button", { name: "Remove floor plan" })).not.toBeInTheDocument();
  });

  it("shows the budget band, else the text entered before bands, else real saved figures, else “Not captured”", async () => {
    const first = await setup({ lead: makeLead({ budgetBand: "30_50l", tentativeBudget: "Around 40 lakh", budgetMin: 1, budgetMax: 2 }) });
    expect(value(first.section, "Budget")).toHaveTextContent(/^₹30–50 L$/);
    first.view.unmount();
    const legacy = await setup({ lead: makeLead({ budgetBand: null, tentativeBudget: "Around 40 lakh, flexible" }) });
    expect(value(legacy.section, "Budget")).toHaveTextContent(/^Around 40 lakh, flexible$/);
    legacy.view.unmount();
    const figures = await setup({ lead: makeLead({ budgetMin: 1800000, budgetMax: 2400000 }) });
    expect(value(figures.section, "Budget")).toHaveTextContent("₹18,00,000 – ₹24,00,000");
    figures.view.unmount();
    // One saved figure is not a range, and a missing one is never drawn as a dash.
    const partial = await setup({ lead: makeLead({ budgetMin: 1800000, budgetMax: null, tentativeBudget: "  " }) });
    expect(value(partial.section, "Budget")).toHaveTextContent(/^Not captured$/);
    expect(partial.section).not.toHaveTextContent(/₹|—/);
  });

  it("leaves unknown stored keys out instead of showing them raw", async () => {
    const lead = makeLead();
    Reflect.set(lead, "roomsInScope", ["kitchen", "terrace_garden"]);
    Reflect.set(lead, "leadTemperature", "lukewarm");
    Reflect.set(lead, "budgetBand", "20_25l");
    Reflect.set(lead, "possessionDate", "2027-02-30");
    const { section } = await setup({ lead });
    expect(value(section, "Rooms in scope")).toHaveTextContent(/^Kitchen$/);
    for (const label of ["Lead temperature", "Budget", "Possession / key date"]) expect(value(section, label)).toHaveTextContent(/^Not captured$/);
  });
});

describe("Lead site and scope: editing", () => {
  it("saves only the changed values, never a stage or next action, and shows them without a reload", async () => {
    const { section, user, writes, invalidate } = await setup();
    const dialog = await openEdit(section, user);
    expect(within(dialog).getByRole("textbox", { name: "Site address" })).toHaveValue("Flat 402, Lake View Residency, Baner");
    expect(within(dialog).getByRole("combobox", { name: /^Lead temperature/ })).toHaveValue("hot");
    expect(within(dialog).getByRole("checkbox", { name: "Kitchen" })).toBeChecked();

    const area = within(dialog).getByRole("textbox", { name: "Carpet area (sq ft)" });
    await user.clear(area);
    await user.type(area, "1600");
    await user.click(within(dialog).getByRole("checkbox", { name: "Kitchen" }));
    await user.click(within(dialog).getByRole("checkbox", { name: "Foyer" }));
    await user.click(within(dialog).getByRole("checkbox", { name: "Dining" }));
    await user.selectOptions(within(dialog).getByRole("combobox", { name: /^Lead temperature/ }), "warm");
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Budget" }), "20_30l");
    const date = within(dialog).getByLabelText("Possession / key date");
    await user.clear(date);
    await user.type(date, "2027-06-15");
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Edit site and scope" })).not.toBeInTheDocument());
    expect(writes()).toEqual([{ method: "PATCH", url: LEAD_URL, payload: {
      // Rooms are saved in list order, each once.
      areaSqft: 1600, possessionDate: "2027-06-15", roomsInScope: ["living_room", "dining", "master_bedroom", "foyer"],
      leadTemperature: "warm", budgetBand: "20_30l"
    } }]);
    for (const forbidden of ["stage", "nextAction", "nextActionAt", "nextActionType", "floorPlan", "tentativeBudget"]) expect(writes()[0]!.payload).not.toHaveProperty(forbidden);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: leadKeys.all });
    await waitFor(() => expect(value(section, "Carpet area")).toHaveTextContent("1,600 sq ft"));
    expect(value(section, "Rooms in scope")).toHaveTextContent("Living room, Dining, Master bedroom, Foyer");
    expect(value(section, "Lead temperature")).toHaveTextContent("Warm");
    expect(value(section, "Budget")).toHaveTextContent("₹20–30 L");
    expect(value(section, "Possession / key date")).toHaveTextContent("15 Jun 2027");
  });

  it("clears values with null and rooms with an empty list, but never the temperature", async () => {
    const { section, user, writes } = await setup();
    const dialog = await openEdit(section, user);
    for (const name of ["Site address", "Builder / project", "Carpet area (sq ft)", "Decision makers", "Referred by"]) {
      await user.clear(within(dialog).getByRole("textbox", { name }));
    }
    await user.clear(within(dialog).getByLabelText("Possession / key date"));
    for (const room of ["Living room", "Kitchen", "Master bedroom"]) await user.click(within(dialog).getByRole("checkbox", { name: room }));
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Budget" }), "");
    const temperature = within(dialog).getByRole("combobox", { name: /^Lead temperature/ });
    expect(temperature).toBeRequired();
    expect(within(temperature).getAllByRole("option").map((option) => option.textContent)).toEqual(["Hot", "Warm", "Cold"]);
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]!.payload).toEqual({
      siteAddress: null, builder: null, areaSqft: null, possessionDate: null, roomsInScope: [],
      decisionMakers: null, referredByName: null, budgetBand: null
    });
    await waitFor(() => expect(within(section).getAllByText("Not captured")).toHaveLength(8));
    expect(value(section, "Lead temperature")).toHaveTextContent("Hot");
  });

  it("lets an older lead be saved without a temperature, and sets one when chosen", async () => {
    const { section, user, writes } = await setup({ lead: olderLead() });
    let dialog = await openEdit(section, user);
    const temperature = within(dialog).getByRole("combobox", { name: "Lead temperature" });
    expect(temperature).not.toBeRequired();
    expect(temperature).toHaveValue("");
    // "Referred by" belongs to referral sources only.
    expect(within(dialog).queryByRole("textbox", { name: "Referred by" })).not.toBeInTheDocument();
    await user.type(within(dialog).getByRole("textbox", { name: "Builder / project" }), "  Cedar Greens  ");
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]!.payload).toEqual({ builder: "Cedar Greens" });
    await waitFor(() => expect(value(section, "Builder / project")).toHaveTextContent("Cedar Greens"));

    dialog = await openEdit(section, user);
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Lead temperature" }), "cold");
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(writes()).toHaveLength(2));
    expect(writes()[1]!.payload).toEqual({ leadTemperature: "cold" });
    await waitFor(() => expect(value(section, "Lead temperature")).toHaveTextContent("Cold"));
  });

  it("checks the values before sending and points at the first invalid field", async () => {
    const { section, user, writes } = await setup();
    const dialog = await openEdit(section, user);
    const area = within(dialog).getByRole("textbox", { name: "Carpet area (sq ft)" });
    for (const [typed, message] of [
      ["99", "Carpet area must be 100 to 50,000 sq ft."], ["50001", "Carpet area must be 100 to 50,000 sq ft."],
      ["1450.5", "Enter the carpet area as a whole number."], ["large", "Enter the carpet area as a whole number."]
    ] as const) {
      await user.clear(area);
      await user.type(area, typed);
      await user.click(within(dialog).getByRole("button", { name: "Save changes" }));
      expect(await within(dialog).findByText(message)).toBeVisible();
      expect(area).toHaveAccessibleDescription(expect.stringContaining(message));
      expect(area).toBeInvalid();
      await waitFor(() => expect(area).toHaveFocus());
    }
    expect(within(dialog).getByRole("alert")).toHaveTextContent("The changes were not saved. Fix the highlighted fields.");
    expect(within(dialog).getByRole("textbox", { name: "Site address" })).toHaveAttribute("maxlength", "300");
    expect(within(dialog).getByRole("textbox", { name: "Builder / project" })).toHaveAttribute("maxlength", "200");
    expect(within(dialog).getByRole("textbox", { name: "Decision makers" })).toHaveAttribute("maxlength", "300");
    expect(within(dialog).getByRole("textbox", { name: "Referred by" })).toHaveAttribute("maxlength", "120");
    expect(writes()).toEqual([]);
    // Correcting the field clears its message.
    await user.clear(area);
    await user.type(area, "100");
    expect(within(dialog).queryByText(/Carpet area must be|whole number\.$/)).not.toBeInTheDocument();
  });

  it("shows server field errors on their fields and keeps what was typed", async () => {
    const { section, user, writes } = await setup({ patch: () => fieldError(400, {
      possessionDate: "Enter a valid calendar date (YYYY-MM-DD).", "roomsInScope.1": "Select rooms from the list.", budgetBand: "Choose a budget band from the list."
    }) });
    const dialog = await openEdit(section, user);
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Budget" }), "above_1cr");
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));

    expect(await within(dialog).findByText("Enter a valid calendar date (YYYY-MM-DD).")).toBeVisible();
    const date = within(dialog).getByLabelText("Possession / key date");
    expect(date).toBeInvalid();
    expect(date).toHaveAccessibleDescription(expect.stringContaining("Enter a valid calendar date"));
    await waitFor(() => expect(date).toHaveFocus());
    expect(within(dialog).getByRole("group", { name: "Rooms in scope" })).toHaveAccessibleDescription("Select rooms from the list.");
    expect(within(dialog).getByRole("combobox", { name: "Budget" })).toHaveAccessibleDescription(expect.stringContaining("Choose a budget band from the list."));
    expect(within(dialog).getByText("The changes were not saved. Fix the highlighted fields.")).toBeVisible();
    expect(within(dialog).getByRole("combobox", { name: "Budget" })).toHaveValue("above_1cr");
    expect(writes()).toHaveLength(1);
    expect(value(section, "Budget")).toHaveTextContent("₹15–20 L");
  });

  it("reports a failed save, keeps the form, and saves on the next attempt", async () => {
    let fail = true;
    const { section, user, writes } = await setup({ patch: () => (fail ? serverError() : undefined) });
    const dialog = await openEdit(section, user);
    await user.type(within(dialog).getByRole("textbox", { name: "Decision makers" }), ", Ms Rao");
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("The changes could not be saved. Try again.");
    expect(dialog).not.toHaveTextContent("Unexpected failure.");
    fail = false;
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Edit site and scope" })).not.toBeInTheDocument());
    expect(writes().map(({ payload }) => payload)).toEqual([{ decisionMakers: "Mr Rao (owner), Mrs Rao, Ms Rao" }, { decisionMakers: "Mr Rao (owner), Mrs Rao, Ms Rao" }]);
  });

  it("disables the form while saving and sends one request", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const { section, user, writes } = await setup({ patch: async () => { await gate; return undefined; } });
    const dialog = await openEdit(section, user);
    await user.type(within(dialog).getByRole("textbox", { name: "Builder / project" }), " Phase 2");
    const save = within(dialog).getByRole("button", { name: "Save changes" });
    await user.click(save);
    await waitFor(() => expect(within(dialog).getByRole("textbox", { name: "Builder / project" })).toBeDisabled());
    expect(within(dialog).getByRole("button", { name: "Cancel" })).toBeDisabled();
    expect(within(dialog).getByRole("group", { name: "Rooms in scope" })).toBeDisabled();
    release();
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Edit site and scope" })).not.toBeInTheDocument());
    expect(writes()).toHaveLength(1);
  });

  it("closes without a request when nothing changed and asks before discarding changes", async () => {
    const { section, user, writes } = await setup();
    let dialog = await openEdit(section, user);
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Edit site and scope" })).not.toBeInTheDocument());

    dialog = await openEdit(section, user);
    await user.click(within(dialog).getByRole("checkbox", { name: "Study" }));
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    const confirm = await screen.findByRole("alertdialog", { name: "Discard unsaved changes?" });
    expect(screen.getByRole("dialog", { name: "Edit site and scope", hidden: true })).toBeInTheDocument();
    await user.click(within(confirm).getAllByRole("button").find((button) => /discard/i.test(button.textContent ?? ""))!);
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Edit site and scope" })).not.toBeInTheDocument());
    expect(writes()).toEqual([]);
    expect(value(section, "Rooms in scope")).toHaveTextContent(/^Living room, Kitchen, Master bedroom$/);
  });

  it("keeps a saved “Referred by” reachable when the source is no longer a referral", async () => {
    const { section, user } = await setup({ lead: makeLead({ source: "Website", referredByName: "Anita Desai" }) });
    const dialog = await openEdit(section, user);
    expect(within(dialog).getByRole("textbox", { name: "Referred by" })).toHaveValue("Anita Desai");
  });

  it("is operable by keyboard with named controls and no accessibility violations", async () => {
    const { section, user, writes } = await setup({ lead: makeLead({ leadTemperature: "warm" }) });
    const edit = within(section).getByRole("button", { name: "Edit site and scope" });
    edit.focus();
    await user.keyboard("{Enter}");
    const dialog = await screen.findByRole("dialog", { name: "Edit site and scope" });
    const rooms = within(dialog).getByRole("group", { name: "Rooms in scope" });
    expect(within(rooms).getAllByRole("checkbox")).toHaveLength(14);
    const fullHome = within(rooms).getByRole("checkbox", { name: "Full home" });
    fullHome.focus();
    await user.keyboard(" ");
    expect(fullHome).toBeChecked();
    await user.tab();
    expect(within(rooms).getByRole("checkbox", { name: "Living room" })).toHaveFocus();
    for (const name of ["Site address", "Builder / project", "Carpet area (sq ft)", "Decision makers", "Referred by"]) expect(within(dialog).getByRole("textbox", { name })).toBeEnabled();
    expect((await axe.run(dialog, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
    within(dialog).getByRole("button", { name: "Save changes" }).focus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]!.payload).toEqual({ roomsInScope: ["full_home"] });
  });
});

describe("Lead site and scope: floor plan", () => {
  it("uploads a first floor plan and shows it without a reload", async () => {
    const { section, user, writes, invalidate } = await setup({ lead: makeLead() });
    expect(value(section, "Floor plan")).toHaveTextContent("Not captured");
    expect(within(section).getByRole("button", { name: "Upload floor plan" })).toHaveAccessibleDescription("One PDF, JPG or PNG file.");
    await user.upload(within(section).getByLabelText("Floor plan file"), pdf());
    await waitFor(() => expect(value(section, "Floor plan")).toHaveTextContent("new-plan.pdf 4 B"));
    expect(writes()).toHaveLength(1);
    expect(writes()[0]).toMatchObject({ method: "PUT", url: FLOOR_PLAN_URL });
    expect(writes()[0]!.file?.name).toBe("new-plan.pdf");
    expect(invalidate).toHaveBeenCalledWith({ queryKey: leadKeys.all });
    expect(within(section).getByRole("button", { name: "Replace floor plan" })).toBeEnabled();
    expect(within(section).getByRole("button", { name: "Remove floor plan" })).toBeEnabled();
    expect(within(section).getByRole("button", { name: "View floor plan" })).toBeEnabled();
  });

  it("opens the file chooser from the keyboard and shows progress while replacing", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const { section, user, writes } = await setup({ put: async () => { await gate; return undefined; } });
    const input = within(section).getByLabelText<HTMLInputElement>("Floor plan file");
    expect(input).toHaveAttribute("accept", ".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png");
    const opened = vi.spyOn(input, "click").mockImplementation(() => {});
    const replace = within(section).getByRole("button", { name: "Replace floor plan" });
    expect(replace).toHaveAccessibleDescription("One PDF, JPG or PNG file. Replacing removes the current file.");
    replace.focus();
    await user.keyboard("{Enter}");
    expect(opened).toHaveBeenCalledTimes(1);

    await user.upload(input, new File(["png"], "revised-plan.png", { type: "image/png" }));
    expect(await within(section).findByRole("status")).toHaveTextContent("Uploading floor plan…");
    expect(within(section).getByRole("button", { name: "Remove floor plan" })).toBeDisabled();
    expect(input).toBeDisabled();
    // The stored file stays listed until the replacement is saved.
    expect(value(section, "Floor plan")).toHaveTextContent("cedar-loft-plan.pdf");
    release();
    await waitFor(() => expect(value(section, "Floor plan")).toHaveTextContent("revised-plan.png"));
    expect(within(section).queryByRole("status")).not.toBeInTheDocument();
    expect(writes()).toHaveLength(1);
    expect(writes()[0]!.file?.name).toBe("revised-plan.png");
  });

  it("rejects an unsupported type, an empty file and an oversize file before any upload", async () => {
    const { section, user, writes } = await setup({ lead: makeLead(), applyAccept: false });
    const input = within(section).getByLabelText("Floor plan file");
    for (const [file, message] of [
      [new File(["doc"], "plan.docx", { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }), "Choose a PDF, JPG or PNG file."],
      [new File(["gif"], "plan.pdf", { type: "image/gif" }), "Choose a PDF, JPG or PNG file."],
      [new File(["exe"], "plan.pdf.exe", { type: "application/pdf" }), "Choose a PDF, JPG or PNG file."],
      [new File([], "empty.pdf", { type: "application/pdf" }), "The file is empty. Choose another file."],
      [pdf("huge.pdf", LEAD_FLOOR_PLAN_MAX_BYTES + 1), "The file is larger than 25 MB. Choose a smaller file."]
    ] as const) {
      await user.upload(input, file);
      expect(await within(section).findByRole("alert")).toHaveTextContent(message);
    }
    expect(writes()).toEqual([]);
    expect(value(section, "Floor plan")).toHaveTextContent("Not captured");
    // A file at the limit, and one whose type the system did not report, go to the server.
    await user.upload(input, pdf("limit.pdf", LEAD_FLOOR_PLAN_MAX_BYTES));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(within(section).queryByRole("alert")).not.toBeInTheDocument();
    await user.upload(input, new File(["jpg"], "SCAN.JPEG", { type: "" }));
    await waitFor(() => expect(writes()).toHaveLength(2));
  });

  it("states a failed upload, offers a retry with the same file, and keeps the stored file meanwhile", async () => {
    let attempt = 0;
    const { section, user, writes } = await setup({ put: () => (++attempt === 1
      ? Response.json({ error: { code: "INVALID_FILE", message: "The file content does not match its type." } }, { status: 400 })
      : attempt === 2 ? serverError() : undefined) });
    await user.upload(within(section).getByLabelText("Floor plan file"), pdf("retry-plan.pdf"));
    const alert = await within(section).findByRole("alert");
    expect(alert).toHaveTextContent("The floor plan was not saved. The file content does not match its type.");
    expect(value(section, "Floor plan")).toHaveTextContent("cedar-loft-plan.pdf");

    await user.click(within(alert).getByRole("button", { name: "Retry upload" }));
    await waitFor(() => expect(writes()).toHaveLength(2));
    // Server faults are not echoed.
    const second = await within(section).findByRole("alert");
    expect(second).toHaveTextContent("The floor plan was not saved.");
    expect(second).not.toHaveTextContent(/Unexpected failure|does not match/);
    await user.click(within(section).getByRole("button", { name: "Retry upload" }));
    await waitFor(() => expect(value(section, "Floor plan")).toHaveTextContent("retry-plan.pdf"));
    expect(writes().map(({ file }) => file?.name)).toEqual(["retry-plan.pdf", "retry-plan.pdf", "retry-plan.pdf"]);
    expect(within(section).queryByRole("alert")).not.toBeInTheDocument();
  });

  it("removes the floor plan only after confirmation", async () => {
    const { section, user, writes, invalidate } = await setup();
    await user.click(within(section).getByRole("button", { name: "Remove floor plan" }));
    let confirm = await screen.findByRole("alertdialog", { name: "Remove floor plan?" });
    expect(confirm).toHaveAccessibleDescription("cedar-loft-plan.pdf will be deleted from this lead. This cannot be undone.");
    await user.click(within(confirm).getByRole("button", { name: "Keep floor plan" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(writes()).toEqual([]);

    await user.click(within(section).getByRole("button", { name: "Remove floor plan" }));
    confirm = await screen.findByRole("alertdialog", { name: "Remove floor plan?" });
    await user.click(within(confirm).getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(value(section, "Floor plan")).toHaveTextContent("Not captured"));
    expect(writes()).toEqual([{ method: "DELETE", url: FLOOR_PLAN_URL }]);
    expect(within(section).queryByRole("alert")).not.toBeInTheDocument();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: leadKeys.all });
    expect(within(section).queryByRole("button", { name: "View floor plan" })).not.toBeInTheDocument();
    expect(within(section).getByRole("button", { name: "Upload floor plan" })).toBeEnabled();
  });

  it("states a failed removal and retries it", async () => {
    let fail = true;
    const { section, user, writes } = await setup({ remove: () => (fail ? serverError() : undefined) });
    await user.click(within(section).getByRole("button", { name: "Remove floor plan" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Remove" }));
    const alert = await within(section).findByRole("alert");
    expect(alert).toHaveTextContent("The floor plan was not removed.");
    expect(value(section, "Floor plan")).toHaveTextContent("cedar-loft-plan.pdf");
    fail = false;
    await user.click(within(alert).getByRole("button", { name: "Retry remove" }));
    await waitFor(() => expect(value(section, "Floor plan")).toHaveTextContent("Not captured"));
    expect(writes()).toHaveLength(2);
    expect(within(section).queryByRole("alert")).not.toBeInTheDocument();
  });

  it("opens the stored file through the authenticated endpoint and releases the object URL", async () => {
    const { section, user, requests } = await setup();
    const createObjectURL = vi.fn(() => "blob:floor-plan");
    const revokeObjectURL = vi.fn();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    await user.click(within(section).getByRole("button", { name: "View floor plan" }));
    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    expect(requests.filter(({ url }) => url === FLOOR_PLAN_URL)).toEqual([{ method: "GET", url: FLOOR_PLAN_URL }]);
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith("blob:floor-plan"));
  });

  it("states when the stored file cannot be opened", async () => {
    const { section, user } = await setup();
    vi.mocked(globalThis.fetch).mockImplementationOnce(async () => Response.json({ error: { code: "NOT_FOUND", message: "No floor plan is stored." } }, { status: 404 }));
    await user.click(within(section).getByRole("button", { name: "View floor plan" }));
    expect(await within(section).findByRole("alert")).toHaveTextContent("The floor plan could not be opened. Try again.");
    expect(within(section).getByRole("button", { name: "View floor plan" })).toBeEnabled();
  });
});

describe("Lead site and scope: permissions", () => {
  it("gives the owning Sales user edit and every floor plan action", async () => {
    const { section } = await setup({ access: owner });
    for (const name of ["Edit site and scope", "View floor plan", "Replace floor plan", "Remove floor plan"]) expect(within(section).getByRole("button", { name })).toBeEnabled();
  });

  it("shows a read-only reader the values and the file name, with no actions", async () => {
    const { section, requests } = await setup({ access: readOnly });
    expect(value(section, "Site address")).toHaveTextContent("Flat 402, Lake View Residency, Baner");
    expect(value(section, "Floor plan")).toHaveTextContent("cedar-loft-plan.pdf 2.4 MB");
    expect(within(section).queryByRole("button")).not.toBeInTheDocument();
    expect(within(section).queryByLabelText("Floor plan file")).not.toBeInTheDocument();
    expect(section).not.toHaveTextContent("One PDF, JPG or PNG file.");
    expect(requests.every(({ method, url }) => method === "GET" && url === LEAD_URL)).toBe(true);
  });

  it("lets a floor plan reader view without changing anything", async () => {
    const { section } = await setup({ access: { canEdit: false, canViewFloorPlan: true, canManageFloorPlan: false } });
    expect(within(section).getAllByRole("button").map((button) => button.textContent)).toEqual(["View floor plan"]);
  });

  it("keeps the values editable without the floor plan grants", async () => {
    const { section } = await setup({ access: { canEdit: true, canViewFloorPlan: false, canManageFloorPlan: false } });
    expect(within(section).getAllByRole("button").map((button) => button.getAttribute("aria-label") ?? button.textContent)).toEqual(["Edit site and scope"]);
    expect(value(section, "Floor plan")).toHaveTextContent("cedar-loft-plan.pdf");
  });
});
