import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ProjectFinanceBucket } from "../../api/types";
import { formatPaise } from "./financeFormat";
import { projectBudgetFiltersFromSearch, projectBudgetPageCsv } from "./projectBudgetList";
import { getProjectBudgetPage, type ProjectBudgetPage } from "./projectFinanceApi";
import { SuperAdminProjectBudgets } from "./SuperAdminProjectBudgets";

vi.mock("./DesignPaymentConfirmations", () => ({ DesignPaymentConfirmations: () => <p>Existing payment workflow</p> }));
vi.mock("./projectFinanceApi", async (importOriginal) => ({ ...await importOriginal<typeof import("./projectFinanceApi")>(), getProjectBudgetPage: vi.fn() }));

const bucket: ProjectFinanceBucket = {
  id: "bucket-one", projectId: "project-one", projectName: "Aurora Villa", projectStatus: "active", clientId: "client-one", clientName: "A Kumar",
  budgetApprovedAt: "2026-09-01T12:00:00Z", budgetStatus: "at_risk", budgetUtilizationBps: 9000,
  estimateId: "estimate-one", estimateVersion: 4, estimateReviewRoundId: "review-one", designPlanVersion: 1, currency: "INR",
  approvedSubtotalPaise: 250_000_000, approvedGstPaise: 45_000_000, approvedContractTotalPaise: 295_000_000,
  targetMarginBps: 2000, targetProfitPaise: 50_000_000, costBudgetPaise: 200_000_000,
  procurementCostPaise: 110_000_000, employeePaymentPaise: 40_000_000, otherExpensePaise: 10_000_000, directSpendPaise: 160_000_000,
  overheadPaise: 20_000_000, recordedCostPaise: 180_000_000, remainingBudgetPaise: 20_000_000,
  currentProfitPaise: 70_000_000, currentMarginBps: 2800, overBudget: false,
  commitmentBudget: { status: "ready", reasonCodes: [], approvedVendorNetPaise: 0, outstandingVendorCommitmentPaise: 0,
    budgetUsedPaise: 180_000_000, availableBudgetPaise: 20_000_000, utilizationBps: 9000, budgetStatus: "at_risk", overBudget: false },
  deadlineAt: "2026-12-01T00:00:00Z", overdueDays: 0, deadlineStatus: "on_track", overdueTaskCount: 0, status: "open", version: 1,
  openedAt: "2026-09-02T00:00:00Z", closedAt: null, createdAt: "2026-09-01T12:00:00Z", updatedAt: "2026-10-01T12:00:00Z"
};
const unequalBucket: ProjectFinanceBucket = {
  ...bucket, id: "bucket-two", projectId: "project-two", projectName: "Cedar Court", clientId: "client-two", budgetStatus: "over_budget", budgetUtilizationBps: 12500,
  approvedSubtotalPaise: 10_003, approvedGstPaise: 1801, approvedContractTotalPaise: 11_804, targetProfitPaise: 2001, costBudgetPaise: 8002,
  procurementCostPaise: 5000, employeePaymentPaise: 0, otherExpensePaise: 0, directSpendPaise: 5000, overheadPaise: 5003,
  commitmentBudget: { status: "ready", reasonCodes: [], approvedVendorNetPaise: 0, outstandingVendorCommitmentPaise: 0,
    budgetUsedPaise: 10_003, availableBudgetPaise: -2001, utilizationBps: 12501, budgetStatus: "over_budget", overBudget: true },
  recordedCostPaise: 10_003, remainingBudgetPaise: -2001, currentProfitPaise: 0, currentMarginBps: 0, overBudget: true
};

function response(items = [bucket], total = 2): ProjectBudgetPage {
  return {
    items, pagination: { limit: 10, offset: 0, total, hasMore: total > 10 }, observedAt: "2026-10-24T08:00:00Z",
    filterOptions: {
      projects: [bucket, unequalBucket].map((item) => ({ id: item.projectId, name: item.projectName })),
      clients: [{ id: "client-one", name: "A Kumar" }, { id: "client-two", name: "A Kumar" }], hasUnlinkedClients: true
    },
    summary: {
      projectCount: 2, approvedSubtotalPaise: 250_010_003, approvedGstPaise: 45_001_801, approvedContractTotalPaise: 295_011_804,
      targetProfitPaise: 50_002_001, costBudgetPaise: 200_008_002, procurementCostPaise: 110_005_000, employeePaymentPaise: 40_000_000,
      otherExpensePaise: 10_000_000, directSpendPaise: 160_005_000, overheadPaise: 20_005_003, recordedCostPaise: 180_010_003,
      remainingBudgetPaise: 19_997_999, currentProfitPaise: 70_000_000, currentMarginBps: 2800, overBudgetProjectCount: 1,
      overdueProjectCount: 0, lateCompletedProjectCount: 0, overdueTaskCount: 0,
      commitmentBudget: { status: "ready", reasonCodes: [], approvedVendorNetPaise: 0, outstandingVendorCommitmentPaise: 0,
        budgetUsedPaise: 180_010_003, availableBudgetPaise: 19_997_999, unresolvedProjectCount: 0, overBudgetProjectCount: 1 }
    }
  };
}

function committedPage(): ProjectBudgetPage {
  const first: ProjectFinanceBucket = { ...bucket,
    approvedSubtotalPaise: 9_000, approvedGstPaise: 1_620, approvedContractTotalPaise: 10_620,
    targetProfitPaise: 1_800, costBudgetPaise: 7_200, procurementCostPaise: 0, employeePaymentPaise: 0,
    otherExpensePaise: 0, directSpendPaise: 0, overheadPaise: 0, recordedCostPaise: 0, remainingBudgetPaise: 7_200,
    currentProfitPaise: 9_000, currentMarginBps: 10_000, budgetStatus: "within_budget", budgetUtilizationBps: 0,
    commitmentBudget: { status: "ready", reasonCodes: [], approvedVendorNetPaise: 5_000,
      outstandingVendorCommitmentPaise: 5_000, budgetUsedPaise: 5_000, availableBudgetPaise: 2_200,
      utilizationBps: 6_944, budgetStatus: "within_budget", overBudget: false } };
  const second: ProjectFinanceBucket = { ...unequalBucket,
    approvedSubtotalPaise: 4_000, approvedGstPaise: 720, approvedContractTotalPaise: 4_720,
    targetProfitPaise: 800, costBudgetPaise: 3_200, procurementCostPaise: 1_000, employeePaymentPaise: 0,
    otherExpensePaise: 0, directSpendPaise: 1_000, overheadPaise: 0, recordedCostPaise: 1_000,
    remainingBudgetPaise: 2_200, currentProfitPaise: 3_000, currentMarginBps: 7_500, overBudget: false,
    budgetStatus: "within_budget", budgetUtilizationBps: 3_125,
    commitmentBudget: { status: "ready", reasonCodes: [], approvedVendorNetPaise: 2_100,
      outstandingVendorCommitmentPaise: 1_100, budgetUsedPaise: 2_100, availableBudgetPaise: 1_100,
      utilizationBps: 6_563, budgetStatus: "within_budget", overBudget: false } };
  const page = response([first, second]);
  page.summary = { ...page.summary, approvedSubtotalPaise: 13_000, approvedGstPaise: 2_340, approvedContractTotalPaise: 15_340,
    targetProfitPaise: 2_600, costBudgetPaise: 10_400, procurementCostPaise: 1_000, employeePaymentPaise: 0,
    otherExpensePaise: 0, directSpendPaise: 1_000, overheadPaise: 0, recordedCostPaise: 1_000,
    remainingBudgetPaise: 9_400, currentProfitPaise: 12_000, currentMarginBps: 9_231, overBudgetProjectCount: 0,
    commitmentBudget: { status: "ready", reasonCodes: [], approvedVendorNetPaise: 7_100,
      outstandingVendorCommitmentPaise: 6_100, budgetUsedPaise: 7_100, availableBudgetPaise: 3_300,
      unresolvedProjectCount: 0, overBudgetProjectCount: 0 } };
  return page;
}

function Location() {
  const location = useLocation();
  return <output data-testid="location">{location.pathname}{location.search}</output>;
}

function renderList(url = "/finance") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return { client, ...render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[url]}><SuperAdminProjectBudgets /><Location /></MemoryRouter></QueryClientProvider>) };
}

beforeEach(() => { vi.mocked(getProjectBudgetPage).mockReset().mockResolvedValue(response()); });

describe("Super Admin project budgets", () => {
  it("displays the lifetime spending total even when the paid project is off-page", async () => {
    const page = committedPage();
    page.items = page.items.slice(0, 1);
    vi.mocked(getProjectBudgetPage).mockResolvedValue(page);
    renderList();
    expect(await screen.findByText("Recorded expenses: ₹10.00")).toBeVisible();
    expect(screen.getByText("Remaining usable budget: ₹33.00")).toBeInTheDocument();
    expect(projectBudgetPageCsv(page, {})).toContain('"Recorded expenses including overheads","10.00"');
  });

  it("withholds unresolved actuals and balances in the portfolio, project row and CSV", async () => {
    const page = committedPage();
    page.items[1].vendorExpenses = { amountPaise: 0, unresolved: true };
    page.summary.vendorExpensesUnresolved = true;
    vi.mocked(getProjectBudgetPage).mockResolvedValue(page);
    renderList();
    expect(await screen.findByText("Recorded expenses: Unavailable")).toBeVisible();
    const row = screen.getByRole("rowheader", { name: /Cedar Court/ }).closest("tr")!;
    expect(row).toHaveTextContent("Recorded: Unavailable");
    expect(row).toHaveTextContent("Vendor payments need reconciliation");
    const csv = projectBudgetPageCsv(page, {});
    expect(csv).toContain('"Recorded expenses including overheads","Unavailable"');
    expect(csv).toContain('"Remaining usable budget","Unavailable"');
  });

  it("sorts through the server and resets pagination while preserving filters", async () => {
    const user = userEvent.setup();
    renderList("/finance?clientId=client-one&offset=10&limit=25");
    await screen.findByRole("rowheader", { name: /Aurora Villa/ });
    await user.click(screen.getByRole("button", { name: "Sort by project" }));
    await waitFor(() => expect(getProjectBudgetPage).toHaveBeenLastCalledWith({ limit:25, offset:0, clientId:"client-one", sortBy:"project", sortDirection:"asc" }));
    expect(screen.getByRole("button", { name:"Sort by project" }).closest("th")).toHaveAttribute("aria-sort", "ascending");
    await user.click(screen.getByRole("button", { name:"Sort by project" }));
    await waitFor(() => expect(getProjectBudgetPage).toHaveBeenLastCalledWith(expect.objectContaining({ sortDirection:"desc" })));
    await user.click(screen.getByRole("button", { name:"Sort by client" }));
    await waitFor(() => expect(getProjectBudgetPage).toHaveBeenLastCalledWith(expect.objectContaining({ sortBy:"client", sortDirection:"asc" })));
  });

  it("uses server page size for numbered navigation and resets offset on size changes", async () => {
    vi.mocked(getProjectBudgetPage).mockImplementation(async filters => ({ ...response([bucket], 78), pagination:{ limit:filters?.limit ?? 10, offset:filters?.offset ?? 0, total:78, hasMore:(filters?.offset ?? 0)+(filters?.limit ?? 10)<78 } }));
    const user = userEvent.setup(); renderList();
    await screen.findByRole("rowheader", { name:/Aurora Villa/ });
    await user.selectOptions(screen.getByRole("combobox", { name:"Projects per page" }), "25");
    await waitFor(() => expect(getProjectBudgetPage).toHaveBeenLastCalledWith({ limit:25, offset:0 }));
    await user.click(screen.getByRole("button", { name:"Page 2" }));
    await waitFor(() => expect(getProjectBudgetPage).toHaveBeenLastCalledWith({ limit:25, offset:25 }));
    expect(screen.getByRole("button", { name:"Page 2" })).toHaveAttribute("aria-current", "page");
    await user.click(screen.getByRole("button", { name:"Next" }));
    await waitFor(() => expect(getProjectBudgetPage).toHaveBeenLastCalledWith({ limit:25, offset:50 }));
    await user.selectOptions(screen.getByRole("combobox", { name:"Projects per page" }), "50");
    await waitFor(() => expect(getProjectBudgetPage).toHaveBeenLastCalledWith({ limit:50, offset:0 }));
  });

  it("uses the same combined basis for unequal project rows, portfolio summary and CSV while labelling recorded costs", async () => {
    const page = committedPage();
    vi.mocked(getProjectBudgetPage).mockResolvedValue(page);
    renderList();
    const first = (await screen.findByRole("rowheader", { name: /Aurora Villa/ })).closest("tr")!;
    const second = screen.getByRole("rowheader", { name: /Cedar Court/ }).closest("tr")!;
    expect(within(first).getByText("₹50", { exact: true })).toBeInTheDocument();
    expect(within(first).getByText("₹22", { exact: true })).toBeInTheDocument();
    expect(first).toHaveTextContent("Recorded: ₹0Outstanding: ₹50");
    expect(within(second).getByText("₹21", { exact: true })).toBeInTheDocument();
    expect(within(second).getByText("₹11", { exact: true })).toBeInTheDocument();
    expect(second).toHaveTextContent("Recorded: ₹10Outstanding: ₹11");
    expect(screen.getByRole("definition", { name: "₹71.00" })).toBeInTheDocument();
    const csv = projectBudgetPageCsv(page, {});
    expect(csv).toContain('"Budget used including outstanding vendor commitments","71.00"');
    expect(csv).toContain('"Recorded expenses including overheads","10.00"');
    expect(csv).toContain('"Outstanding vendor commitments","61.00"');
    expect(csv).toContain('"Remaining usable budget","33.00"');
    expect(csv).toContain('"90.00","50.00","0.00","18.00","72.00","22.00","69.44"');
    expect(csv).toContain('"40.00","21.00","0.00","8.00","32.00","11.00","65.63"');
  });

  it("shows verified used and remaining subtotals across pages with explicit exclusions", async () => {
    const page = committedPage();
    page.items = page.items.slice(0, 1);
    page.summary.vendorExpensesUnresolved = true;
    page.summary.commitmentBudget = { status: "needs_reconciliation", reasonCodes: ["invalid_expense_linkage"],
      approvedVendorNetPaise: 5_000, outstandingVendorCommitmentPaise: 5_000, budgetUsedPaise: 5_000,
      availableBudgetPaise: 2_200, unresolvedProjectCount: 1, overBudgetProjectCount: null };
    vi.mocked(getProjectBudgetPage).mockResolvedValue(page);
    renderList();
    expect(await screen.findByText(/1 project excluded pending reconciliation/)).toBeVisible();
    expect(screen.getByText("Budget Used").closest("div")).toHaveTextContent("₹50");
    expect(screen.getByText("Remaining usable budget (verified subtotal): ₹22.00")).toBeVisible();
    expect(screen.getByText("Recorded expenses: Unavailable")).toBeVisible();
    expect(projectBudgetPageCsv(page, {})).toContain('"Remaining usable budget (verified subtotal)","22.00"');
  });

  it("withholds unresolved portfolio totals instead of adding only the ready projects", async () => {
    const page = committedPage();
    page.items[1] = { ...page.items[1], commitmentBudget: {
      status: "needs_reconciliation", reasonCodes: ["unlinked_procurement_expense"], approvedVendorNetPaise: 2_100,
      outstandingVendorCommitmentPaise: null, budgetUsedPaise: null, availableBudgetPaise: null,
      utilizationBps: null, budgetStatus: null, overBudget: null } };
    page.summary.commitmentBudget = { status: "needs_reconciliation", reasonCodes: ["unlinked_procurement_expense"],
      approvedVendorNetPaise: 7_100, outstandingVendorCommitmentPaise: null, budgetUsedPaise: null,
      availableBudgetPaise: null, unresolvedProjectCount: 1, overBudgetProjectCount: null };
    vi.mocked(getProjectBudgetPage).mockResolvedValue(page);
    renderList();
    expect(await screen.findByRole("definition", { name: "Budget Used: unavailable" })).toHaveTextContent("Unavailable");
    expect(screen.getByRole("definition", { name: "₹130.00" })).toBeInTheDocument();
    const row = screen.getByRole("rowheader", { name: /Cedar Court/ }).closest("tr")!;
    expect(row).toHaveTextContent("Recorded: ₹10Outstanding: UnavailableApproved commitments: ₹21");
    expect(within(row).queryByText("Within budget")).not.toBeInTheDocument();
    const csv = projectBudgetPageCsv(page, {});
    expect(csv).toContain('"Budget used including outstanding vendor commitments","Unavailable"');
    expect(csv).toContain('"Remaining usable budget","Unavailable"');
    expect(csv).toContain('"Approved vendor commitments","71.00"');
    expect(csv).toContain('"Recorded expenses including overheads","10.00"');
  });

  it.each(["missing", "malformed"])("shows unavailable summary and row values for %s projections", async kind => {
    const page = committedPage();
    page.summary.commitmentBudget = kind === "missing" ? undefined : { ...page.summary.commitmentBudget!, budgetUsedPaise: 1_000 };
    page.items[0].commitmentBudget = kind === "missing" ? undefined : { ...page.items[0].commitmentBudget!, availableBudgetPaise: 7_200 };
    vi.mocked(getProjectBudgetPage).mockResolvedValue(page);
    renderList();
    expect(await screen.findByRole("definition", { name: "Budget Used: unavailable" })).toBeInTheDocument();
    const row = screen.getByRole("rowheader", { name: /Aurora Villa/ }).closest("tr")!;
    expect(row).toHaveTextContent("Recorded: ₹0Outstanding: Unavailable");
    expect(within(row).queryByText("₹50", { exact: true })).not.toBeInTheDocument();
    expect(within(row).queryByText("₹72", { exact: true })).toBeInTheDocument();
    expect(within(row).getByText("Not available")).toBeInTheDocument();
    expect(projectBudgetPageCsv(page, {})).toContain('"Budget used including outstanding vendor commitments","Unavailable"');
  });

  it("labels same-name projects with canonical IDs while selecting and routing by UUID", async () => {
    const first = { ...bucket, projectNumber: "Lisno000011" };
    const second = { ...unequalBucket, projectName: bucket.projectName, projectNumber: "Lisno000027" };
    const third = { ...bucket, id: "bucket-three", projectId: "project-three", projectNumber: null };
    const page = response([first, second, third], 3);
    page.filterOptions.projects = [first, second, third].map(item => ({ id: item.projectId, name: item.projectName, projectNumber: item.projectNumber }));
    vi.mocked(getProjectBudgetPage).mockResolvedValue(page);
    renderList();
    const select = await screen.findByRole("combobox", { name: "Project" });
    await screen.findByRole("option", { name: "Aurora Villa · Project ID: Lisno000011" });
    expect(within(select).getByRole("option", { name: "Aurora Villa · Project ID: Lisno000027" })).toHaveValue("project-two");
    expect(within(select).getByRole("option", { name: "Aurora Villa · Project ID not assigned" })).toHaveValue("project-three");
    const row = screen.getByText("Project ID: Lisno000027").closest("tr")!;
    expect(within(row).getByRole("link", { name: "View details for Aurora Villa" }).getAttribute("href")).toContain("project-two");
    await userEvent.selectOptions(select, "project-two");
    await waitFor(() => expect(getProjectBudgetPage).toHaveBeenLastCalledWith({ limit: 10, offset: 0, projectId: "project-two" }));
  });

  it("uses matching portfolio totals rather than loaded rows, and shows exact source budget arithmetic", async () => {
    renderList();
    const totals = await screen.findByRole("definition", { name: formatPaise(250_010_003) });
    expect(totals).toHaveTextContent("₹25 L");
    expect(screen.getByRole("definition", { name: formatPaise(50_002_001) })).toBeInTheDocument();
    expect(screen.getByRole("definition", { name: formatPaise(200_008_002) })).toBeInTheDocument();
    expect(screen.getByText("Showing 1 to 1 of 2 projects")).toBeInTheDocument();
    const row = screen.getByRole("rowheader", { name: /Aurora Villa/ }).closest("tr")!;
    expect(within(row).getByText("90% used")).toBeInTheDocument();
    expect(within(row).getByText("₹18,00,000")).toBeInTheDocument();
    expect(within(row).getAllByText("₹2,00,000")).toHaveLength(2);
    expect(within(row).getByText("At risk")).toBeInTheDocument();
    expect(screen.getByText(/Dates select budgets by approval date/)).toHaveTextContent("current lifetime totals");
    expect(getProjectBudgetPage).toHaveBeenCalledExactlyOnceWith({ limit: 10, offset: 0 });
  });

  it("retains signed overrun and does not infer missing utilization, status, or client identity", async () => {
    vi.mocked(getProjectBudgetPage).mockResolvedValue(response([unequalBucket, { ...bucket, clientId: undefined, clientName: undefined, commitmentBudget: undefined, budgetStatus: undefined, budgetUtilizationBps: null }]));
    renderList();
    const row = (await screen.findByRole("rowheader", { name: /Cedar Court/ })).closest("tr")!;
    expect(within(row).getByText(formatPaise(-2001))).toBeInTheDocument();
    expect(within(row).getByText("125.01% used")).toBeInTheDocument();
    const unknown = screen.getByRole("rowheader", { name: /Aurora Villa/ }).closest("tr")!;
    expect(within(unknown).getByText("Utilization unavailable")).toBeInTheDocument();
    expect(within(unknown).getByText("Not available")).toBeInTheDocument();
    expect(within(unknown).getByText("Name unavailable")).toBeInTheDocument();
    expect(within(unknown).queryByText("Unlinked client")).not.toBeInTheDocument();
  });

  it("requests only the selected page and resets pagination when a stable client ID filter changes", async () => {
    const user = userEvent.setup();
    vi.mocked(getProjectBudgetPage).mockImplementation(async (filters) => ({ ...response([bucket], 24), pagination: { limit: 10, offset: filters?.offset ?? 0, total: 24, hasMore: true } }));
    renderList();
    await screen.findByRole("link", { name: "View details for Aurora Villa" });
    await user.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => expect(getProjectBudgetPage).toHaveBeenLastCalledWith({ limit: 10, offset: 10 }));
    expect(await screen.findByText("Showing 11 to 11 of 24 projects")).toBeInTheDocument();
    await user.selectOptions(screen.getByRole("combobox", { name: "Client" }), "client-two");
    await waitFor(() => expect(getProjectBudgetPage).toHaveBeenLastCalledWith({ limit: 10, offset: 0, clientId: "client-two" }));
    expect(screen.getByRole("option", { name: "A Kumar (1)" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "A Kumar (2)" })).toBeInTheDocument();
    expect(screen.getByTestId("location")).toHaveTextContent("clientId=client-two");
    expect(screen.getByTestId("location")).not.toHaveTextContent("offset=");
  });

  it("preserves URL selection through detail links and handles combined native filters", async () => {
    const user = userEvent.setup();
    renderList("/finance?search=Aurora&financeStage=open&offset=10");
    const link = await screen.findByRole("link", { name: "View details for Aurora Villa" });
    expect(new URL(link.getAttribute("href")!, "http://localhost").searchParams.get("returnTo")).toBe("/finance?search=Aurora&financeStage=open&offset=10");
    await user.selectOptions(screen.getByRole("combobox", { name: "Budget status" }), "at_risk");
    await user.selectOptions(screen.getByRole("combobox", { name: "Client" }), "__unlinked__");
    const filterControl = screen.getByLabelText("More filters");
    expect(filterControl).toHaveTextContent(/^$/);
    expect(filterControl).toHaveAttribute("title", "More filters");
    await user.click(filterControl);
    expect(filterControl.closest("details")).toHaveAttribute("open");
    await user.selectOptions(screen.getByRole("combobox", { name: "Project lifecycle" }), "active");
    await waitFor(() => expect(getProjectBudgetPage).toHaveBeenLastCalledWith({ limit: 10, offset: 0, search: "Aurora", financeStage: "open", budgetStatus: "at_risk", unlinkedClient: true, projectStatus: "active" }));
    expect(screen.getByLabelText("More filters (1 active)")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getByTestId("location")).toHaveTextContent(/^\/finance$/);
  });

  it("applies search and inclusive approval dates without treating date input as historical spending", async () => {
    const user = userEvent.setup();
    renderList();
    await screen.findByRole("link", { name: "View details for Aurora Villa" });
    await user.type(screen.getByRole("searchbox", { name: "Search projects" }), "Aurora");
    expect(getProjectBudgetPage).toHaveBeenCalledTimes(1);
    await user.keyboard("{Enter}");
    await waitFor(() => expect(getProjectBudgetPage).toHaveBeenLastCalledWith({ limit: 10, offset: 0, search: "Aurora" }));
    fireEvent.change(screen.getByLabelText("Budget approved from"), { target: { value: "2026-10-01" } });
    fireEvent.change(screen.getByLabelText("Budget approved to"), { target: { value: "2026-09-30" } });
    await user.click(screen.getByRole("button", { name: "Apply dates" }));
    expect(screen.getByRole("alert")).toHaveTextContent("start date must be on or before");
    expect(getProjectBudgetPage).toHaveBeenCalledTimes(2);
    fireEvent.change(screen.getByLabelText("Budget approved from"), { target: { value: "2026-09-01" } });
    await user.click(screen.getByRole("button", { name: "Apply dates" }));
    await waitFor(() => expect(getProjectBudgetPage).toHaveBeenLastCalledWith({ limit: 10, offset: 0, search: "Aurora", approvedFrom: "2026-09-01", approvedTo: "2026-09-30" }));
  });

  it("labels previous selection during a pending filter change and disables stale export", async () => {
    const user = userEvent.setup();
    let resolveNext!: (page: ProjectBudgetPage) => void;
    vi.mocked(getProjectBudgetPage).mockResolvedValueOnce(response()).mockImplementationOnce(() => new Promise((resolve) => { resolveNext = resolve; }));
    renderList();
    await screen.findByRole("link", { name: "View details for Aurora Villa" });
    await user.selectOptions(screen.getByRole("combobox", { name: "Project" }), "project-two");
    expect(screen.getByText(/still show the previous selection/)).toHaveAttribute("role", "status");
    expect(screen.getByRole("link", { name: "View details for Aurora Villa" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Export current page" })).toBeDisabled();
    await act(async () => resolveNext(response([unequalBucket], 1)));
    expect(await screen.findByRole("link", { name: "View details for Cedar Court" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Export current page" })).toBeEnabled();
  });

  it("shows actionable load failures and retries, then distinguishes a no-match result", async () => {
    const user = userEvent.setup();
    vi.mocked(getProjectBudgetPage).mockRejectedValueOnce(new Error("failed")).mockResolvedValueOnce(response([], 0));
    renderList("/finance?search=Missing");
    expect(await screen.findByRole("alert")).toHaveTextContent("could not be loaded");
    expect(screen.queryByRole("definition")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { name: "No projects match these filters" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Export current page" })).toBeDisabled();
  });

  it("keeps budget navigation accessible without the portfolio initial-payment panel", async () => {
    renderList();
    const region = await screen.findByRole("region", { name: "Project budget details" });
    expect(region).toHaveAttribute("tabindex", "0");
    expect(region).toHaveAccessibleDescription("Scroll horizontally to view all budget columns.");
    expect(screen.queryByText("Initial payment confirmations")).not.toBeInTheDocument();
    expect(screen.queryByText("Existing payment workflow")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View details for Aurora Villa" })).toHaveAttribute("href", expect.stringContaining("/finance/projects/project-one"));
    expect(screen.getByRole("navigation", { name: "Project budgets pagination" })).toBeInTheDocument();
  });
});

describe("current-page budget CSV", () => {
  it("normalizes unsupported paging and sorting options", () => {
    expect(projectBudgetFiltersFromSearch(new URLSearchParams("limit=11&offset=-1&sortBy=money&sortDirection=desc"))).toEqual({ limit:10, offset:0 });
    expect(projectBudgetFiltersFromSearch(new URLSearchParams("limit=25&sortBy=client&sortDirection=invalid"))).toEqual({ limit:25, offset:0, sortBy:"client", sortDirection:"asc" });
  });
  it("exports exact paise-to-rupee values and separate matching totals without inventing unreturned rows", () => {
    const csv = projectBudgetPageCsv(response([unequalBucket], 24), { limit: 10, offset: 0, approvedFrom: "2026-09-01", clientId: "client-two" });
    expect(csv).toContain('"Matching projects","24"');
    expect(csv).toContain('"Current page rows","1"');
    expect(csv).toContain('"Reserved margin (20%)","500020.01"');
    expect(csv).toContain('"Total usable budget","2000080.02"');
    expect(csv).toContain('"100.03","100.03","50.03","20.01","80.02","-20.01","125.01"');
    expect(csv).toContain('"Budget approved from (UTC, inclusive)","2026-09-01"');
    expect(csv).toContain("current lifetime totals");
    expect(csv).not.toContain("Aurora Villa");
  });

  it("escapes formula-capable project/client/search text while keeping signed financial values numeric", () => {
    const csv = projectBudgetPageCsv(response([{ ...unequalBucket, projectName: '=HYPERLINK("https://invalid")', clientName: "\t+SUM(1,2)" }]), { search: "@SUM(1,2)" });
    expect(csv).toContain('"\'=HYPERLINK(""https://invalid"")"');
    expect(csv).toContain('"\'\t+SUM(1,2)"');
    expect(csv).toContain('"\'@SUM(1,2)"');
    expect(csv).toContain('"-20.01"');
    expect(csv).not.toContain('"\'-20.01"');
  });

  it("parses supported page sizes without allowing ambiguous client selection", () => {
    expect(projectBudgetFiltersFromSearch(new URLSearchParams("limit=100&offset=-10&clientId=client-one&unlinkedClient=true&budgetStatus=garbage"))).toEqual({ limit: 100, offset: 0, unlinkedClient: true });
  });
});
