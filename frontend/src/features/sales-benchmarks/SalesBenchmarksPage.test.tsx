import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Role } from "../../api/authorization-contract";
import { ApiError } from "../../api/client";
import { safeReturnPath } from "../../app/routePaths";
import { registeredRoute } from "../../app/routeRegistry";
import { PermissionRoute } from "../../auth/PermissionRoute";
import { isNavigationGroup, navigationForAuthorization } from "../../components/layout/navigation";
import { authorizationFor } from "../../test/authFixtures";
import { SalesBenchmarksPage } from "./SalesBenchmarksPage";
import { fullBenchmarks, lostDeal, thinBenchmarks, wonDeal } from "./salesBenchmarks.test-fixtures";
import type { PastDeal, SalesBenchmarks } from "./salesBenchmarksApi";

const auth = vi.hoisted(() => ({ status: "authenticated", user: { id: "user-1", role: "super_admin" as string }, authorization: null as unknown }));
const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() }));
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => auth }));
vi.mock("../../api/client", async (original) => ({ ...(await original<typeof import("../../api/client")>()), apiClient: api }));

let benchmarks: SalesBenchmarks;
let deals: PastDeal[];
const getCalls = (path: string) => api.get.mock.calls.filter(([called]) => called === path).length;

function signIn(role: Role) {
  auth.user = { id: "user-1", role };
  auth.authorization = authorizationFor(role);
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const route = registeredRoute("/admin/sales-benchmarks");
  if (route.permission === null) throw new Error("The Sales benchmarks route must be permission-gated.");
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/admin/sales-benchmarks"]}>
        <PermissionRoute permission={route.permission} presentationRoles={route.presentationRoles}>
          <SalesBenchmarksPage />
        </PermissionRoute>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

const table = (name: string) => screen.findByRole("table", { name });
const rowOf = (within_: HTMLElement, name: string) => within(within_).getByRole("rowheader", { name }).closest("tr")!;
const setDate = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => {
  vi.resetAllMocks();
  // Only the clock is faked, so "today" is 17 Dec 2026 in India while timers stay real.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-17T04:30:00.000Z"));
  signIn("super_admin");
  benchmarks = fullBenchmarks;
  deals = [wonDeal, lostDeal];
  api.get.mockImplementation(async (path: string) => {
    if (path === "/sales-benchmarks") return benchmarks;
    if (path === "/historical-deals") return { items: deals };
    throw new Error(`Unexpected GET ${path}`);
  });
});
afterEach(() => { vi.useRealTimers(); });

describe("Sales benchmarks page: figures", () => {
  it("shows the summary and every table with a caption and scoped headers", async () => {
    renderPage();
    expect(await screen.findByRole("heading", { level: 1, name: "Sales benchmarks" })).toBeInTheDocument();

    const summary = await screen.findByLabelText("Benchmark summary");
    expect(within(summary).getByText("Closed deals counted").nextElementSibling).toHaveTextContent("14");
    expect(within(summary).getByText("Average deal value").nextElementSibling).toHaveTextContent("₹12,50,000");
    expect(within(summary).getByText("Average days to close").nextElementSibling).toHaveTextContent("37 days");
    expect(within(summary).getByText("Median days to close").nextElementSibling).toHaveTextContent("34.5 days");

    const stages = await table("Time in each stage");
    expect(within(stages).getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual(["Stage", "Won median days", "Lost median days"]);
    expect(within(stages).getAllByRole("rowheader").map((cell) => cell.textContent)).toEqual([
      "New lead", "Contacted", "Site visit", "Design meeting", "Estimate in progress", "Estimate sent", "Negotiation"
    ]);
    expect(within(rowOf(stages, "New lead")).getAllByRole("cell").map((cell) => cell.textContent)).toEqual(["1 day (8 deals)", "3.5 days (6 deals)"]);

    const conversion = await table("Stage conversion");
    expect(within(conversion).getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual(["From → to", "Eligible", "Direct", "Skipped", "Insufficient evidence", "Rate"]);
    expect(within(rowOf(conversion, "New lead to Contacted")).getAllByRole("cell").map((cell) => cell.textContent)).toEqual(["14", "12", "0", "0", "85.7%"]);
    expect(within(rowOf(conversion, "Negotiation to Won")).getAllByRole("cell").map((cell) => cell.textContent)).toEqual(["8", "6", "0", "0", "75%"]);

    const bySource = await table("Conversion by source");
    expect(within(bySource).getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual(["Source", "Closed", "Won", "Win rate"]);
    expect(within(rowOf(bySource, "Instagram")).getAllByRole("cell").map((cell) => cell.textContent)).toEqual(["8", "5", "62.5%"]);

    const byBand = await table("Conversion by budget band");
    expect(within(rowOf(byBand, "₹20–30 L")).getAllByRole("cell").map((cell) => cell.textContent)).toEqual(["6", "4", "66.7%"]);
    for (const header of screen.getAllByRole("columnheader")) expect(header).toHaveAttribute("scope", "col");
    for (const header of screen.getAllByRole("rowheader")) expect(header).toHaveAttribute("scope", "row");
  });

  it("says how many deals are missing wherever a figure is null, using that figure's own sample", async () => {
    benchmarks = thinBenchmarks;
    renderPage();
    const summary = await screen.findByLabelText("Benchmark summary");
    expect(within(summary).getByText("Closed deals counted").nextElementSibling).toHaveTextContent("3");
    expect(within(summary).getByText("Average deal value").nextElementSibling).toHaveTextContent("Not enough closed deals yet (2 of 5)");
    expect(within(summary).getByText("Median days to close").nextElementSibling).toHaveTextContent("Not enough closed deals yet (1 of 5)");

    const stages = await table("Time in each stage");
    expect(within(rowOf(stages, "Site visit")).getAllByRole("cell").map((cell) => cell.textContent)).toEqual(["4.5 days (7 deals)", "Not enough closed deals yet (3 of 5)"]);
    expect(within(rowOf(stages, "Design meeting")).getAllByRole("cell").map((cell) => cell.textContent)).toEqual([
      "Not enough closed deals yet (4 of 5)", "Not enough closed deals yet (0 of 5)"
    ]);
    expect(within(rowOf(await table("Stage conversion"), "Site visit to Design meeting")).getAllByRole("cell").at(-1)).toHaveTextContent("Not enough closed deals yet (4 of 5)");
    expect(within(rowOf(await table("Conversion by source"), "Walk-in")).getAllByRole("cell").at(-1)).toHaveTextContent("Not enough closed deals yet (2 of 5)");
    // A band key the app does not know is shown as stored, not relabelled.
    expect(within(rowOf(await table("Conversion by budget band"), "legacy_band")).getAllByRole("cell").at(-1)).toHaveTextContent("Not enough closed deals yet (1 of 5)");
  });

  it("uses the server's minimum sample rather than a number of its own", async () => {
    benchmarks = { ...thinBenchmarks, minimumSample: 8 };
    renderPage();
    expect(within(await screen.findByLabelText("Benchmark summary")).getByText("Not enough closed deals yet (2 of 8)")).toBeInTheDocument();
  });

  it("lists each repeated lost reason, and says so when there is none", async () => {
    benchmarks = { ...fullBenchmarks, lostReasonFlags: [...fullBenchmarks.lostReasonFlags, { stage: "negotiation", lostReason: "chose_competitor", count: 4 }] };
    const first = renderPage();
    const patterns = (await screen.findByRole("heading", { level: 2, name: "Patterns to look at" })).closest("section")!;
    expect(within(patterns).getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "Price too high — 3 losses at Estimate sent", "Chose a competitor — 4 losses at Negotiation"
    ]);
    first.unmount();

    benchmarks = thinBenchmarks;
    renderPage();
    const empty = (await screen.findByRole("heading", { level: 2, name: "Patterns to look at" })).closest("section")!;
    expect(within(empty).queryByRole("listitem")).not.toBeInTheDocument();
    expect(within(empty).getByText("No lost reason has repeated at one stage yet.")).toBeInTheDocument();
  });

  it("shows an empty state instead of tables when no deal has closed", async () => {
    benchmarks = { ...fullBenchmarks, closedDeals: 0, stages: [], stageConversion: [], bySource: [], byBudgetBand: [], lostReasonFlags: [] };
    deals = [];
    renderPage();
    expect(await screen.findByText(/No closed deals yet\. Benchmarks appear once/)).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(await screen.findByText(/No past deals yet\. Add one/)).toBeInTheDocument();
  });

  it("shows an empty row for a table with nothing in it", async () => {
    benchmarks = { ...fullBenchmarks, bySource: [], byBudgetBand: [] };
    renderPage();
    expect(within(await table("Conversion by source")).getByText("No closed deals with a source yet.")).toBeInTheDocument();
    expect(within(await table("Conversion by budget band")).getByText("No closed deals with a budget band yet.")).toBeInTheDocument();
  });

  it("shows loading, then an error that can be retried without hiding past deals", async () => {
    let fail = true;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    api.get.mockImplementation(async (path: string) => {
      if (path === "/historical-deals") return { items: deals };
      await gate;
      if (fail) throw new ApiError(500, "INTERNAL", "boom");
      return benchmarks;
    });
    renderPage();
    expect(await screen.findByText("Loading sales benchmarks…")).toBeInTheDocument();
    release();
    expect(await screen.findByText("Sales benchmarks could not be loaded.")).toBeInTheDocument();
    expect(await table("Past deals")).toBeInTheDocument();
    fail = false;
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await table("Time in each stage")).toBeInTheDocument();
  });

  it("replaces the page with a denial when the server refuses the reader", async () => {
    api.get.mockRejectedValue(new ApiError(403, "FORBIDDEN", "Forbidden"));
    renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent("Sales benchmarks are not available to your account.");
    expect(screen.queryByRole("button", { name: "Add past deal" })).not.toBeInTheDocument();
  });
});

describe("Sales benchmarks page: who can reach it", () => {
  it.each(["estimator_sales", "designer", "procurement", "client"] as const)("does not open or read anything for a %s", async (role) => {
    signIn(role);
    renderPage();
    expect(screen.queryByRole("heading", { name: "Sales benchmarks" })).not.toBeInTheDocument();
    expect(api.get).not.toHaveBeenCalled();
  });

  it("does not open for an Admin whose read permission was withdrawn", () => {
    auth.user = { id: "user-1", role: "admin" };
    auth.authorization = authorizationFor("admin", ["projects.list"]);
    renderPage();
    expect(screen.queryByRole("heading", { name: "Sales benchmarks" })).not.toBeInTheDocument();
    expect(api.get).not.toHaveBeenCalled();
  });

  it("offers the navigation item to Super Admin and Admin with the read permission only", () => {
    const labels = (role: Role, authorization = authorizationFor(role)) =>
      navigationForAuthorization(role, authorization).filter((item) => !isNavigationGroup(item)).map((item) => item.label);
    expect(labels("super_admin")).toContain("Sales benchmarks");
    expect(labels("admin")).toContain("Sales benchmarks");
    expect(labels("estimator_sales")).not.toContain("Sales benchmarks");
    expect(labels("designer")).not.toContain("Sales benchmarks");
    expect(labels("admin", authorizationFor("admin", ["projects.list"]))).not.toContain("Sales benchmarks");
    // Holding the permission is not enough for a role the page is not presented to.
    expect(labels("estimator_sales", authorizationFor("estimator_sales", ["sales.benchmarks.read"]))).not.toContain("Sales benchmarks");
    // A sign-in that started on the page returns to it only for the roles it is presented to.
    expect(safeReturnPath("super_admin", "/admin/sales-benchmarks")).toBe("/admin/sales-benchmarks");
    expect(safeReturnPath("admin", "/admin/sales-benchmarks")).toBe("/admin/sales-benchmarks");
    expect(safeReturnPath("estimator_sales", "/admin/sales-benchmarks")).toBe("/estimator-sales");
    expect(registeredRoute("/admin/sales-benchmarks")).toMatchObject({ permission: "sales.benchmarks.read", presentationRoles: ["admin", "super_admin"] });
  });
});

describe("Sales benchmarks page: past deals", () => {
  it("lists past deals with labels, dates and whole rupees", async () => {
    renderPage();
    const list = await table("Past deals");
    expect(within(list).getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual([
      "Outcome", "Source", "Budget band", "Property type", "Closed", "Deal value", "Entered by", "Actions"
    ]);
    const won = rowOf(list, "Instagram");
    expect(within(won).getAllByRole("cell").slice(0, 6).map((cell) => cell.textContent)).toEqual(["Won", "₹20–30 L", "3BHK", "17 Dec 2026", "₹18,50,000", "Meera Owner"]);
    const lost = rowOf(list, "Customer referral");
    expect(within(lost).getAllByRole("cell").slice(0, 6).map((cell) => cell.textContent)).toEqual([
      "Lost · Price too high", "—Not recorded", "Villa", "5 Apr 2025", "—Not recorded", "—Unknown"
    ]);
  });

  it("gives an Admin the list read-only", async () => {
    signIn("admin");
    renderPage();
    const list = await table("Past deals");
    expect(within(list).getByRole("rowheader", { name: "Instagram" })).toBeInTheDocument();
    expect(within(list).queryByRole("columnheader", { name: "Actions" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add past deal" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Edit / })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Remove / })).not.toBeInTheDocument();
  });

  it("tells an Admin plainly when nothing has been entered", async () => {
    signIn("admin");
    deals = [];
    renderPage();
    expect(await screen.findByText("No past deals have been entered yet.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add past deal" })).not.toBeInTheDocument();
  });

  it("adds a won deal by keyboard and refreshes both the list and the figures", async () => {
    const user = userEvent.setup();
    api.post.mockResolvedValue({ ...wonDeal, id: "deal-3" });
    renderPage();
    const add = await screen.findByRole("button", { name: "Add past deal" });
    await table("Time in each stage");
    add.focus();
    await user.keyboard("{Enter}");

    const panel = await screen.findByRole("dialog", { name: "Add past deal" });
    expect(within(panel).queryByLabelText(/Lost reason/)).not.toBeInTheDocument();
    expect(within(panel).queryByLabelText(/Deal value/)).not.toBeInTheDocument();
    expect(within(within(panel).getByRole("group", { name: "Stage dates" })).getAllByLabelText(/^Entered /).map((input) => input.getAttribute("name"))).toEqual([
      "stageDates.new_lead", "stageDates.contacted", "stageDates.site_visit", "stageDates.design_meeting",
      "stageDates.estimate_in_progress", "stageDates.estimate_sent", "stageDates.negotiation"
    ]);

    await user.selectOptions(within(panel).getByLabelText(/^Outcome/), "Won");
    await user.type(within(panel).getByLabelText(/^Source/), "  Instagram ");
    await user.selectOptions(within(panel).getByLabelText(/^Budget band/), "₹20–30 L");
    await user.type(within(panel).getByLabelText(/^Property type/), "3BHK");
    setDate("Entered New lead", "2026-11-01");
    setDate("Entered Site visit", "2026-11-09");
    setDate("Closed date*", "2026-12-10");
    await user.type(within(panel).getByLabelText(/Deal value/), "1850000");
    const before = { figures: getCalls("/sales-benchmarks"), list: getCalls("/historical-deals") };
    // The submit button sits in the panel footer, tied to the form by its `form` attribute.
    const save = within(panel).getByRole("button", { name: "Add past deal" });
    expect(save).toHaveAttribute("form", "past-deal-form");
    save.focus();
    await user.keyboard("{Enter}");

    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    expect(api.post).toHaveBeenCalledWith("/historical-deals", {
      outcome: "won", source: "Instagram", propertyType: "3BHK", budgetBand: "20_30l",
      stageDates: { new_lead: "2026-11-01", site_visit: "2026-11-09" }, closedDate: "2026-12-10", lostReason: null, dealValueRupees: 1850000
    });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Add past deal" })).not.toBeInTheDocument());
    expect(await screen.findByText("Past deal added.")).toHaveAttribute("role", "status");
    expect(getCalls("/sales-benchmarks")).toBe(before.figures + 1);
    expect(getCalls("/historical-deals")).toBe(before.list + 1);
  });

  it("adds a lost deal with its reason and no deal value", async () => {
    const user = userEvent.setup();
    api.post.mockResolvedValue(lostDeal);
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Add past deal" }));
    await user.selectOptions(screen.getByLabelText(/^Outcome/), "Won");
    await user.type(screen.getByLabelText(/Deal value/), "500");
    // Changing the outcome hides the value; it must not be sent.
    await user.selectOptions(screen.getByLabelText(/^Outcome/), "Lost");
    expect(screen.queryByLabelText(/Deal value/)).not.toBeInTheDocument();
    await user.type(screen.getByLabelText(/^Source/), "Walk-in");
    await user.type(screen.getByLabelText(/^Property type/), "Villa");
    setDate("Entered Contacted", "2026-10-02");
    setDate("Closed date*", "2026-10-20");
    await user.click(within(screen.getByRole("dialog", { name: "Add past deal" })).getByRole("button", { name: "Add past deal" }));
    expect(await screen.findByText("Choose why the deal was lost.")).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByLabelText(/^Lost reason/)).toHaveFocus());
    expect(screen.getByLabelText(/^Lost reason/)).toHaveAttribute("aria-invalid", "true");

    await user.selectOptions(screen.getByLabelText(/^Lost reason/), "Price too high");
    await user.click(within(screen.getByRole("dialog", { name: "Add past deal" })).getByRole("button", { name: "Add past deal" }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/historical-deals", {
      outcome: "lost", source: "Walk-in", propertyType: "Villa", budgetBand: null,
      stageDates: { contacted: "2026-10-02" }, closedDate: "2026-10-20", lostReason: "price_too_high", dealValueRupees: null
    }));
  });

  it("shows every client rule on its own control and sends nothing", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Add past deal" }));
    const panel = await screen.findByRole("dialog", { name: "Add past deal" });
    const submit = () => user.click(within(panel).getByRole("button", { name: "Add past deal" }));

    await submit();
    expect(within(panel).getByText("The past deal was not saved. Fix the highlighted fields.")).toHaveAttribute("role", "alert");
    expect(within(panel).getByText("Choose whether the deal was won or lost.")).toBeInTheDocument();
    expect(within(panel).getByText("Enter the source.")).toBeInTheDocument();
    expect(within(panel).getByText("Enter the property type.")).toBeInTheDocument();
    expect(within(panel).getByText("Choose the closed date.")).toBeInTheDocument();
    expect(within(panel).getByText("Enter the date for at least one stage.")).toBeInTheDocument();
    expect(within(panel).getByRole("group", { name: "Stage dates" })).toHaveAccessibleDescription(/Enter the date for at least one stage\./);
    await waitFor(() => expect(within(panel).getByLabelText(/^Outcome/)).toHaveFocus());

    await user.selectOptions(within(panel).getByLabelText(/^Outcome/), "Won");
    await user.type(within(panel).getByLabelText(/^Source/), "Instagram");
    await user.type(within(panel).getByLabelText(/^Property type/), "3BHK");
    await user.type(within(panel).getByLabelText(/Deal value/), "-5");
    setDate("Entered New lead", "2026-11-10");
    setDate("Entered Contacted", "2026-11-08");
    setDate("Entered Estimate sent", "2026-12-12");
    setDate("Entered Negotiation", "2026-12-18");
    setDate("Closed date*", "2026-12-11");
    await submit();

    expect(within(panel).queryByText("Enter the date for at least one stage.")).not.toBeInTheDocument();
    expect(within(panel).getByLabelText("Entered Contacted")).toHaveAccessibleDescription("This cannot be before the New lead date.");
    expect(within(panel).getByLabelText("Entered Estimate sent")).toHaveAccessibleDescription("A stage date cannot be after the closed date.");
    expect(within(panel).getByLabelText("Entered Negotiation")).toHaveAccessibleDescription("A stage date cannot be in the future.");
    expect(within(panel).getByLabelText("Entered New lead")).not.toHaveAttribute("aria-invalid");
    expect(within(panel).getByLabelText(/Deal value/)).toHaveAccessibleDescription(/Enter the deal value as a whole number of rupees, 0 or more\./);
    await waitFor(() => expect(within(panel).getByLabelText("Entered Contacted")).toHaveFocus());

    setDate("Closed date*", "2026-12-18");
    await submit();
    expect(within(panel).getByLabelText(/^Closed date/)).toHaveAccessibleDescription("The closed date cannot be in the future.");
    expect(api.post).not.toHaveBeenCalled();

    // Correcting a control clears its own message.
    setDate("Entered Contacted", "2026-11-10");
    expect(within(panel).getByLabelText("Entered Contacted")).not.toHaveAttribute("aria-invalid");
  });

  it.each([
    ["stageDates", "Stage dates must be in order."],
    ["stageDates.site_visit", "Site visit cannot be before Contacted."]
  ] as const)("shows a server message keyed %s where it belongs", async (key, message) => {
    const user = userEvent.setup();
    api.patch.mockRejectedValue(new ApiError(400, "VALIDATION_ERROR", "Invalid request", { [key]: message }));
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Edit Won deal from Instagram, closed 17 Dec 2026" }));
    const panel = await screen.findByRole("dialog", { name: "Edit past deal" });
    await user.click(within(panel).getByRole("button", { name: "Save changes" }));

    expect(await within(panel).findByText(message)).toBeInTheDocument();
    expect(within(panel).getByText("The past deal was not saved. Fix the highlighted fields.")).toBeInTheDocument();
    const siteVisit = within(panel).getByLabelText("Entered Site visit");
    if (key === "stageDates") {
      expect(within(panel).getByRole("group", { name: "Stage dates" })).toHaveAccessibleDescription(new RegExp(message));
      // The group message is announced from every date in the group.
      expect(siteVisit).toHaveAccessibleDescription(message);
      await waitFor(() => expect(within(panel).getByLabelText("Entered New lead")).toHaveFocus());
    } else {
      expect(siteVisit).toHaveAccessibleDescription(message);
      expect(siteVisit).toHaveAttribute("aria-invalid", "true");
      expect(within(panel).getByLabelText("Entered New lead")).not.toHaveAttribute("aria-invalid");
      await waitFor(() => expect(siteVisit).toHaveFocus());
    }
    expect(screen.getByRole("dialog", { name: "Edit past deal" })).toBeInTheDocument();
  });

  it("shows the other server field messages on their fields and reads out one it cannot place", async () => {
    const user = userEvent.setup();
    api.patch.mockRejectedValue(new ApiError(400, "VALIDATION_ERROR", "Invalid request", {
      outcome: "Outcome is not valid.", source: "Source is too long.", propertyType: "Property type is required.", budgetBand: "Unknown band.",
      closedDate: "Closed date is in the future.", dealValueRupees: "Deal value cannot be negative.", lostReason: "Lost reason is for lost deals.", other: "Something else."
    }));
    renderPage();
    await user.click(await screen.findByRole("button", { name: /^Edit Won deal/ }));
    const panel = await screen.findByRole("dialog", { name: "Edit past deal" });
    await user.click(within(panel).getByRole("button", { name: "Save changes" }));

    expect(await within(panel).findByText("Outcome is not valid.")).toBeInTheDocument();
    expect(within(panel).getByLabelText(/^Source/)).toHaveAccessibleDescription(/Source is too long\./);
    expect(within(panel).getByLabelText(/^Property type/)).toHaveAccessibleDescription("Property type is required.");
    expect(within(panel).getByLabelText(/^Budget band/)).toHaveAccessibleDescription("Unknown band.");
    expect(within(panel).getByLabelText(/^Closed date/)).toHaveAccessibleDescription("Closed date is in the future.");
    expect(within(panel).getByLabelText(/Deal value/)).toHaveAccessibleDescription(/Deal value cannot be negative\./);
    // Lost reason is not on screen for a Won deal, so its message goes to the form alert.
    expect(within(panel).getByText("Lost reason is for lost deals. Something else.")).toBeInTheDocument();
  });

  it("tells a user whose permission was withdrawn mid-edit", async () => {
    const user = userEvent.setup();
    api.patch.mockRejectedValue(new ApiError(403, "FORBIDDEN", "Forbidden"));
    renderPage();
    await user.click(await screen.findByRole("button", { name: /^Edit Won deal/ }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("Your account can no longer change past deals.")).toBeInTheDocument();
  });

  it("edits a deal with its saved values and refreshes both queries", async () => {
    const user = userEvent.setup();
    api.patch.mockResolvedValue({ ...lostDeal, propertyType: "Row house" });
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Edit Lost deal from Customer referral, closed 5 Apr 2025" }));
    await table("Time in each stage");
    const panel = await screen.findByRole("dialog", { name: "Edit past deal" });
    expect(within(panel).getByLabelText(/^Outcome/)).toHaveValue("lost");
    expect(within(panel).getByLabelText(/^Source/)).toHaveValue("Customer referral");
    expect(within(panel).getByLabelText(/^Budget band/)).toHaveValue("");
    expect(within(panel).getByLabelText("Entered Contacted")).toHaveValue("2025-03-01");
    expect(within(panel).getByLabelText(/^Closed date/)).toHaveValue("2025-04-05");
    expect(within(panel).getByLabelText(/^Lost reason/)).toHaveValue("price_too_high");

    await user.clear(within(panel).getByLabelText(/^Property type/));
    await user.type(within(panel).getByLabelText(/^Property type/), "Row house");
    await user.selectOptions(within(panel).getByLabelText(/^Lost reason/), "Timeline mismatch");
    setDate("Entered New lead", "2025-02-20");
    const before = { figures: getCalls("/sales-benchmarks"), list: getCalls("/historical-deals") };
    await user.click(within(panel).getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(api.patch).toHaveBeenCalledTimes(1));
    expect(api.patch).toHaveBeenCalledWith("/historical-deals/deal-2", {
      outcome: "lost", source: "Customer referral", propertyType: "Row house", budgetBand: null,
      stageDates: { new_lead: "2025-02-20", contacted: "2025-03-01" }, closedDate: "2025-04-05", lostReason: "timeline_mismatch", dealValueRupees: null
    });
    expect(await screen.findByText("Past deal updated.")).toBeInTheDocument();
    expect(getCalls("/sales-benchmarks")).toBe(before.figures + 1);
    expect(getCalls("/historical-deals")).toBe(before.list + 1);
    expect(api.post).not.toHaveBeenCalled();
  });

  it("asks before removing, and removes only on confirmation", async () => {
    const user = userEvent.setup();
    api.delete.mockResolvedValue({ deleted: true });
    renderPage();
    const remove = await screen.findByRole("button", { name: "Remove Won deal from Instagram, closed 17 Dec 2026" });
    await table("Time in each stage");
    remove.focus();
    await user.keyboard("{Enter}");

    const confirm = await screen.findByRole("alertdialog", { name: "Remove this past deal?" });
    expect(confirm).toHaveAccessibleDescription(/Won deal from Instagram, closed 17 Dec 2026\. It will no longer count toward the benchmarks\./);
    expect(api.delete).not.toHaveBeenCalled();
    await waitFor(() => expect(within(confirm).getByRole("button", { name: "Keep past deal" })).toHaveFocus());
    await user.keyboard("{Enter}");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(api.delete).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Remove Won deal from Instagram, closed 17 Dec 2026" }));
    const before = { figures: getCalls("/sales-benchmarks"), list: getCalls("/historical-deals") };
    deals = [lostDeal];
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Remove past deal" }));

    await waitFor(() => expect(api.delete).toHaveBeenCalledTimes(1));
    expect(api.delete.mock.calls[0]![0]).toBe("/historical-deals/deal%2F1");
    expect(await screen.findByText("Past deal removed.")).toBeInTheDocument();
    await waitFor(() => expect(within(screen.getByRole("table", { name: "Past deals" })).queryByRole("rowheader", { name: "Instagram" })).not.toBeInTheDocument());
    expect(getCalls("/sales-benchmarks")).toBe(before.figures + 1);
    expect(getCalls("/historical-deals")).toBe(before.list + 1);
    await waitFor(() => expect(screen.getByRole("heading", { level: 2, name: "Past deals" })).toHaveFocus());
  });

  it("keeps the confirmation open with a message when removal fails", async () => {
    const user = userEvent.setup();
    api.delete.mockRejectedValue(new ApiError(500, "INTERNAL", "boom"));
    renderPage();
    await user.click(await screen.findByRole("button", { name: /^Remove Won deal/ }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Remove past deal" }));
    expect(await within(screen.getByRole("alertdialog")).findByText("The past deal could not be removed. Try again.")).toBeInTheDocument();
    expect(within(screen.getByRole("table", { name: "Past deals", hidden: true })).getByRole("rowheader", { name: "Instagram", hidden: true })).toBeInTheDocument();
  });

  it("asks before discarding a half-entered deal", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Add past deal" }));
    const panel = await screen.findByRole("dialog", { name: "Add past deal" });
    await user.type(within(panel).getByLabelText(/^Source/), "Instagram");
    await user.click(within(panel).getByRole("button", { name: "Cancel" }));
    expect(await screen.findByRole("alertdialog", { name: "Discard unsaved changes?" })).toBeInTheDocument();
  });
});
