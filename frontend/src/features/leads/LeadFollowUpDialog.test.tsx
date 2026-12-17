import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { tokenStorage } from "../../api/client";
import type { Lead, LeadStage } from "../../api/types";
import { LeadFollowUpDialog } from "./LeadFollowUpDialog";
import { leadKeys } from "./leadsApi";

const ENDPOINT = "/api/v1/leads/lead-cedar/activities";
type Respond = (payload: Record<string, unknown>) => Response | Promise<Response>;

function savedResponse(payload: Record<string, unknown>) {
  return Response.json({ data: {
    activity: { id: "activity-new", leadId: "lead-cedar", actorId: "sales-1", actorName: "Sales", occurredAt: "2026-12-10T06:00:00.000Z", createdAt: "2026-12-10T06:00:00.000Z", ...payload },
    lead: { id: "lead-cedar", stage: payload.stage ?? payload.expectedStage }
  } }, { status: 201 });
}

function setup({ stage = "contacted", targetStage, respond = savedResponse }: { stage?: LeadStage; targetStage?: LeadStage; respond?: Respond } = {}) {
  tokenStorage.set("sales-token");
  const posts: Array<Record<string, unknown>> = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (url === ENDPOINT && init?.method === "POST") {
      const payload = JSON.parse(String(init.body)) as Record<string, unknown>;
      posts.push(payload);
      return respond(payload);
    }
    throw new Error(`Unhandled request: ${init?.method ?? "GET"} ${url}`);
  });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(queryClient, "invalidateQueries");
  const onClose = vi.fn();
  const onSaved = vi.fn();
  const lead: Pick<Lead, "id" | "stage"> = { id: "lead-cedar", stage };
  const view = render(<QueryClientProvider client={queryClient}>
    <LeadFollowUpDialog lead={lead} targetStage={targetStage} onClose={onClose} onSaved={onSaved} />
  </QueryClientProvider>);
  const user = userEvent.setup();
  return { posts, onClose, onSaved, invalidate, user, view, queryClient };
}

const panel = () => screen.getByRole("dialog", { name: "Log follow-up" });
const field = (role: "combobox" | "textbox" | "button", name: string) => within(panel()).getByRole(role, { name });
const save = () => within(panel()).getByRole("button", { name: "Save follow-up" });

async function pickDate(user: ReturnType<typeof userEvent.setup>, label: string) {
  await user.click(field("button", "Next action date"));
  await user.click(within(screen.getByRole("dialog", { name: "Choose next action date" })).getByRole("button", { name: label }));
}

async function fillTouch(user: ReturnType<typeof userEvent.setup>) {
  await user.selectOptions(field("combobox", "Type"), "call");
  await user.selectOptions(field("combobox", "Outcome"), "reached");
}

beforeEach(() => {
  // 11:30 on 10 Dec 2026 in India, so the allowed window is 10–17 Dec in any runner time zone.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-10T06:00:00.000Z"));
});
afterEach(() => { vi.useRealTimers(); });

describe("Log follow-up form", () => {
  it("names every control and offers the specified choices in order", () => {
    setup();
    expect(within(panel()).getByText("Stage unchanged")).toBeVisible();
    const options = (name: string) => within(field("combobox", name)).getAllByRole("option").slice(1).map((option) => option.textContent);
    expect(options("Type")).toEqual(["Call", "WhatsApp", "Meeting", "Site visit", "Design meeting"]);
    expect(options("Outcome")).toEqual(["Reached", "No answer", "Asked for time", "Not interested"]);
    expect(options("Next action")).toEqual(["Call", "WhatsApp", "Meeting", "Site visit", "Design meeting", "Send estimate"]);
    expect(field("textbox", "Client said")).toHaveAttribute("maxlength", "280");
    expect(field("combobox", "Type")).toBeRequired();
    expect(field("combobox", "Outcome")).toBeRequired();
    expect(field("combobox", "Next action")).toBeRequired();
    expect(field("textbox", "Client said")).not.toBeRequired();
    expect(field("button", "Next action date")).toHaveAccessibleDescription(/Required/);
    expect(within(panel()).queryByRole("combobox", { name: "Lost reason" })).not.toBeInTheDocument();
    expect(within(panel()).queryByRole("textbox", { name: "Competitor name" })).not.toBeInTheDocument();
    const order = [field("combobox", "Type"), field("combobox", "Outcome"), field("textbox", "Client said"), field("combobox", "Next action"), field("button", "Next action date")];
    order.slice(1).forEach((control, index) => expect(order[index]!.compareDocumentPosition(control) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy());
  });

  it("blocks an incomplete follow-up, announces the errors and focuses the first invalid field", async () => {
    const { user, posts, onClose } = setup();
    await user.click(save());
    expect(await within(panel()).findByRole("alert")).toHaveTextContent("The follow-up was not saved. Fix the highlighted fields.");
    expect(field("combobox", "Type")).toBeInvalid();
    expect(field("combobox", "Type")).toHaveAccessibleDescription("Choose the follow-up type.");
    expect(field("combobox", "Outcome")).toHaveAccessibleDescription("Choose the outcome.");
    expect(field("combobox", "Next action")).toHaveAccessibleDescription("Choose the next action.");
    expect(field("button", "Next action date")).toHaveAccessibleDescription(/Choose the next action date\./);
    await waitFor(() => expect(field("combobox", "Type")).toHaveFocus());
    expect(posts).toEqual([]);
    expect(onClose).not.toHaveBeenCalled();

    await user.selectOptions(field("combobox", "Type"), "whatsapp");
    expect(field("combobox", "Type")).toBeValid();
    expect(field("combobox", "Outcome")).toBeInvalid();
  });

  it("limits the next action date to today through seven days ahead in India time", async () => {
    const { user } = setup();
    await user.click(field("button", "Next action date"));
    const calendar = screen.getByRole("dialog", { name: "Choose next action date" });
    const day = (label: string) => within(calendar).getByRole("button", { name: label });
    expect(day("9 December 2026")).toHaveAttribute("aria-disabled", "true");
    expect(day("18 December 2026")).toHaveAttribute("aria-disabled", "true");
    expect(day("10 December 2026")).not.toHaveAttribute("aria-disabled");
    expect(day("17 December 2026")).not.toHaveAttribute("aria-disabled");
    await user.click(day("18 December 2026"));
    expect(screen.getByRole("dialog", { name: "Choose next action date" })).toBeVisible();
    expect(field("button", "Next action date")).toHaveTextContent("Select date");
    await user.click(day("17 December 2026"));
    expect(field("button", "Next action date")).toHaveTextContent("17 December 2026");
    expect(within(panel()).getByText("Today to 17 Dec 2026.")).toBeVisible();
  });

  it("saves from the keyboard, refreshes lead queries and closes", async () => {
    const { user, posts, onClose, onSaved, invalidate } = setup();
    await fillTouch(user);
    await user.selectOptions(field("combobox", "Next action"), "site_visit");
    await pickDate(user, "12 December 2026");
    await user.type(field("textbox", "Client said"), "  Wants a visit on Saturday  {Enter}");
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(posts).toEqual([{
      type: "call", outcome: "reached", note: "Wants a visit on Saturday", expectedStage: "contacted",
      nextActionType: "site_visit", nextActionDate: "2026-12-12"
    }]);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: leadKeys.all });
    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ activity: expect.objectContaining({ id: "activity-new" }) }));
  });

  it("shows the stage change it will record and sends it with the stage last seen", async () => {
    const { user, posts, onClose } = setup({ stage: "contacted", targetStage: "site_visit" });
    expect(within(panel()).getByText(/Contacted → Site visit/)).toBeVisible();
    expect(within(panel()).queryByText("Stage unchanged")).not.toBeInTheDocument();
    await fillTouch(user);
    await user.selectOptions(field("combobox", "Next action"), "call");
    await pickDate(user, "10 December 2026");
    await user.click(save());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(posts[0]).toMatchObject({ stage: "site_visit", expectedStage: "contacted", note: null });
  });

  it("asks for a lost reason instead of a next action when the lead is moved to Lost", async () => {
    const { user, posts, onClose } = setup({ stage: "negotiation", targetStage: "lost" });
    expect(within(panel()).getByText(/Negotiation → Lost/)).toBeVisible();
    expect(within(panel()).queryByRole("combobox", { name: "Next action" })).not.toBeInTheDocument();
    expect(within(panel()).queryByRole("button", { name: "Next action date" })).not.toBeInTheDocument();
    expect(within(field("combobox", "Lost reason")).getAllByRole("option").slice(1).map((option) => option.textContent)).toEqual([
      "Price too high", "Chose a competitor", "Timeline mismatch", "Project on hold", "Not reachable", "Scope not a fit", "Other"
    ]);
    expect(field("textbox", "Competitor name")).toHaveAttribute("maxlength", "120");
    expect(field("textbox", "Competitor name")).toBeRequired();
    await fillTouch(user);

    await user.click(save());
    expect(field("combobox", "Lost reason")).toHaveAccessibleDescription("Choose why the lead was lost.");
    expect(posts).toEqual([]);

    await user.selectOptions(field("combobox", "Lost reason"), "chose_competitor");
    expect(field("textbox", "Competitor name")).toBeRequired();
    await user.click(save());
    expect(field("textbox", "Competitor name")).toHaveAccessibleDescription("Enter the competitor's name.");
    expect(posts).toEqual([]);

    await user.selectOptions(field("combobox", "Lost reason"), "other");
    expect(field("textbox", "Competitor name")).toBeRequired();
    expect(field("textbox", "Client said")).toBeRequired();
    await user.click(save());
    expect(field("textbox", "Client said")).toHaveAccessibleDescription(/Describe the reason in “Client said”\./);
    expect(posts).toEqual([]);

    await user.selectOptions(field("combobox", "Lost reason"), "chose_competitor");
    await user.type(field("textbox", "Competitor name"), "Acme Interiors");
    await user.click(save());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(posts).toEqual([{
      type: "call", outcome: "reached", note: null, expectedStage: "negotiation", stage: "lost",
      lostReason: "chose_competitor", competitorName: "Acme Interiors"
    }]);
  });

  it("saves a Won lead without a next action or lost fields", async () => {
    const { user, posts, onClose } = setup({ stage: "negotiation", targetStage: "won" });
    expect(within(panel()).queryByRole("combobox", { name: "Next action" })).not.toBeInTheDocument();
    expect(within(panel()).queryByRole("combobox", { name: "Lost reason" })).not.toBeInTheDocument();
    await fillTouch(user);
    await user.click(save());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(posts).toEqual([{ type: "call", outcome: "reached", note: null, expectedStage: "negotiation", stage: "won" }]);
  });

  it("shows the server's field messages on their fields and keeps the form open", async () => {
    const { user, onClose, invalidate } = setup({ respond: () => Response.json({ error: {
      code: "VALIDATION_ERROR", message: "Request validation failed",
      fields: { nextActionDate: "The next action date cannot be in the past.", outcome: "Choose a valid outcome." }
    } }, { status: 400 }) });
    await fillTouch(user);
    await user.selectOptions(field("combobox", "Next action"), "call");
    await pickDate(user, "10 December 2026");
    await user.click(save());
    expect(await within(panel()).findByRole("alert")).toHaveTextContent("The follow-up was not saved. Fix the highlighted fields.");
    expect(field("button", "Next action date")).toHaveAccessibleDescription(/The next action date cannot be in the past\./);
    expect(field("combobox", "Outcome")).toHaveAccessibleDescription("Choose a valid outcome.");
    expect(field("combobox", "Outcome")).toBeInvalid();
    await waitFor(() => expect(field("combobox", "Outcome")).toHaveFocus());
    expect(field("combobox", "Type")).toHaveValue("call");
    expect(field("combobox", "Type")).toBeEnabled();
    expect(onClose).not.toHaveBeenCalled();
    expect(invalidate).not.toHaveBeenCalled();
  });

  it("explains a stage conflict, refreshes the lead and lets the user save again", async () => {
    let conflict = true;
    const { user, posts, onClose, invalidate } = setup({ targetStage: "site_visit", respond: (payload) => conflict
      ? Response.json({ error: { code: "LEAD_STAGE_CONFLICT", message: "Lead stage changed" } }, { status: 409 })
      : savedResponse(payload) });
    await fillTouch(user);
    await user.selectOptions(field("combobox", "Next action"), "call");
    await pickDate(user, "11 December 2026");
    await user.click(save());
    expect(await within(panel()).findByRole("alert")).toHaveTextContent("This lead's stage was changed elsewhere. The latest stage is shown now; review it and save again.");
    expect(invalidate).toHaveBeenCalledWith({ queryKey: leadKeys.all });
    expect(onClose).not.toHaveBeenCalled();
    expect(field("combobox", "Type")).toHaveValue("call");
    conflict = false;
    await user.click(save());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(posts).toHaveLength(2);
  });

  it("reports an unexpected failure without losing what was entered", async () => {
    const { user, onClose } = setup({ respond: () => Response.json({ error: { code: "INTERNAL", message: "boom" } }, { status: 500 }) });
    await fillTouch(user);
    await user.selectOptions(field("combobox", "Next action"), "call");
    await pickDate(user, "11 December 2026");
    await user.click(save());
    expect(await within(panel()).findByRole("alert")).toHaveTextContent("The follow-up could not be saved. Try again.");
    expect(field("combobox", "Next action")).toHaveValue("call");
    expect(save()).toBeEnabled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("disables the form while saving", async () => {
    let complete!: (response: Response) => void;
    const { user, posts, onClose } = setup({ respond: () => new Promise<Response>((resolve) => { complete = resolve; }) });
    await fillTouch(user);
    await user.selectOptions(field("combobox", "Next action"), "call");
    await pickDate(user, "11 December 2026");
    await user.click(save());
    await waitFor(() => expect(field("combobox", "Type")).toBeDisabled());
    for (const control of [field("combobox", "Outcome"), field("textbox", "Client said"), field("combobox", "Next action"), field("button", "Next action date")]) expect(control).toBeDisabled();
    expect(within(panel()).getByRole("button", { name: "Cancel" })).toBeDisabled();
    expect(save()).toBeDisabled();
    expect(save()).toHaveAttribute("aria-busy", "true");
    await act(async () => complete(savedResponse(posts[0]!)));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(posts).toHaveLength(1);
  });

  it("closes an untouched form at once and confirms before discarding entries, without saving", async () => {
    const clean = setup({ targetStage: "site_visit" });
    await clean.user.click(within(panel()).getByRole("button", { name: "Cancel" }));
    expect(clean.onClose).toHaveBeenCalledTimes(1);
    expect(clean.posts).toEqual([]);
    clean.view.unmount();
    vi.restoreAllMocks();

    const dirty = setup({ targetStage: "site_visit" });
    await dirty.user.selectOptions(field("combobox", "Type"), "meeting");
    await dirty.user.click(within(panel()).getByRole("button", { name: "Cancel" }));
    const confirm = screen.getByRole("alertdialog", { name: "Discard unsaved changes?" });
    expect(dirty.onClose).not.toHaveBeenCalled();
    await dirty.user.click(within(confirm).getByRole("button", { name: "Keep editing" }));
    expect(field("combobox", "Type")).toHaveValue("meeting");
    await dirty.user.keyboard("{Escape}");
    await dirty.user.click(within(screen.getByRole("alertdialog", { name: "Discard unsaved changes?" })).getByRole("button", { name: "Discard changes" }));
    expect(dirty.onClose).toHaveBeenCalledTimes(1);
    expect(dirty.posts).toEqual([]);
  });

  const NURTURE_REASON = "Say why the lead is moving to Nurture in “Client said”.";

  it("requires the reason in “Client said” and allows 7 days when a lead is moved to Nurture", async () => {
    const { user, posts, onClose } = setup({ stage: "negotiation", targetStage: "nurture" });
    expect(within(panel()).getByText(/Negotiation → Nurture/)).toBeVisible();
    expect(field("textbox", "Client said")).toBeRequired();
    expect(field("textbox", "Client said")).toHaveAccessibleDescription(/The reason for moving to Nurture\./);
    // A Nurture lead still needs a next action.
    expect(field("combobox", "Next action")).toBeRequired();
    expect(within(panel()).getByText("Today to 17 Dec 2026.")).toBeVisible();
    expect(within(panel()).queryByRole("combobox", { name: "Lost reason" })).not.toBeInTheDocument();

    await user.click(field("button", "Next action date"));
    const calendar = screen.getByRole("dialog", { name: "Choose next action date" });
    const day = (label: string) => within(calendar).getByRole("button", { name: label });
    expect(day("9 December 2026")).toHaveAttribute("aria-disabled", "true");
    // Day eight is unavailable in Nurture too.
    expect(day("18 December 2026")).toHaveAttribute("aria-disabled", "true");
    await user.click(day("17 December 2026"));
    expect(field("button", "Next action date")).toHaveTextContent("17 December 2026");

    await fillTouch(user);
    await user.selectOptions(field("combobox", "Next action"), "call");
    await user.click(save());
    expect(await within(panel()).findByRole("alert")).toHaveTextContent("The follow-up was not saved. Fix the highlighted fields.");
    expect(field("textbox", "Client said")).toBeInvalid();
    expect(field("textbox", "Client said")).toHaveAccessibleDescription(new RegExp(NURTURE_REASON));
    await waitFor(() => expect(field("textbox", "Client said")).toHaveFocus());
    expect(posts).toEqual([]);

    // Blank space is not a reason.
    await user.type(field("textbox", "Client said"), "   ");
    await user.click(save());
    expect(field("textbox", "Client said")).toHaveAccessibleDescription(new RegExp(NURTURE_REASON));
    expect(posts).toEqual([]);

    await user.type(field("textbox", "Client said"), "Moving abroad until March");
    await user.click(save());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(posts).toEqual([{
      type: "call", outcome: "reached", note: "Moving abroad until March", expectedStage: "negotiation", stage: "nurture",
      nextActionType: "call", nextActionDate: "2026-12-17"
    }]);
  });

  it("does not ask for the reason again on a lead already in Nurture, and still allows 7 days", async () => {
    const { user, posts, onClose } = setup({ stage: "nurture" });
    expect(within(panel()).getByText("Stage unchanged")).toBeVisible();
    expect(field("textbox", "Client said")).not.toBeRequired();
    expect(field("textbox", "Client said")).not.toHaveAccessibleDescription(/moving to Nurture/);
    expect(within(panel()).getByText("Today to 17 Dec 2026.")).toBeVisible();
    await fillTouch(user);
    await user.selectOptions(field("combobox", "Next action"), "whatsapp");
    await pickDate(user, "17 December 2026");
    await user.click(save());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(posts).toEqual([{ type: "call", outcome: "reached", note: null, expectedStage: "nurture", nextActionType: "whatsapp", nextActionDate: "2026-12-17" }]);
  });

  it("restores the seven-day window and the optional “Client said” when a lead leaves Nurture", async () => {
    const { user, posts } = setup({ stage: "nurture", targetStage: "contacted" });
    expect(within(panel()).getByText(/Nurture → Contacted/)).toBeVisible();
    expect(field("textbox", "Client said")).not.toBeRequired();
    expect(within(panel()).getByText("Today to 17 Dec 2026.")).toBeVisible();
    await user.click(field("button", "Next action date"));
    const calendar = screen.getByRole("dialog", { name: "Choose next action date" });
    expect(within(calendar).getByRole("button", { name: "17 December 2026" })).not.toHaveAttribute("aria-disabled");
    expect(within(calendar).getByRole("button", { name: "18 December 2026" })).toHaveAttribute("aria-disabled", "true");
    await user.click(within(calendar).getByRole("button", { name: "18 December 2026" }));
    expect(field("button", "Next action date")).toHaveTextContent("Select date");
    expect(posts).toEqual([]);
  });

  it("shows the server's Nurture reason message on “Client said”", async () => {
    const { user, onClose } = setup({ stage: "negotiation", targetStage: "nurture", respond: () => Response.json({ error: {
      code: "VALIDATION_ERROR", message: "Request validation failed", fields: { note: NURTURE_REASON }
    } }, { status: 400 }) });
    await fillTouch(user);
    await user.selectOptions(field("combobox", "Next action"), "call");
    await pickDate(user, "16 December 2026");
    await user.type(field("textbox", "Client said"), "Later");
    await user.click(save());
    await waitFor(() => expect(field("textbox", "Client said")).toBeInvalid());
    expect(field("textbox", "Client said")).toHaveAccessibleDescription(new RegExp(NURTURE_REASON));
    expect(onClose).not.toHaveBeenCalled();
  });
});
