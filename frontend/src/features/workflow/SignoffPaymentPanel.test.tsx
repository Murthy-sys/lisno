import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { useFeedback } from "../../components/feedback/FeedbackProvider";
import { ApiError } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { authorizationFor } from "../../test/authFixtures";
import { renderWithQuery } from "../../test/render";
import { decideSignoffReceipt, getReceiptFile, getSignoffAgreement, getSignoffPayments, submitSignoffReceipt, type SignoffPayments } from "./designSignoffEvidenceApi";
import { DesignerSignoffReceiptStatus, PmcEstimatedVendorAmount, SignoffPaymentHistory } from "./SignoffPaymentPanel";

vi.mock("../../auth/AuthProvider", () => ({ useAuth: vi.fn() }));
vi.mock("./designSignoffEvidenceApi", async importOriginal => ({
  ...await importOriginal<typeof import("./designSignoffEvidenceApi")>(),
  getSignoffPayments: vi.fn(),
  getSignoffAgreement: vi.fn(),
  decideSignoffReceipt: vi.fn(),
  getReceiptFile: vi.fn(),
  submitSignoffReceipt: vi.fn()
}));

function asRole(role: "designer" | "finance_head" | "client" | "super_admin") {
  vi.mocked(useAuth).mockReturnValue({
    user: { id: role, role, name: "Test member", email: "tester@example.test" },
    authorization: authorizationFor(role, [
      "projects.signoff_payments.read",
      ...(role === "finance_head" ? ["projects.signoff_payments.review" as const] : []),
      ...(role === "client" ? ["projects.signoff_payments.submit", "projects.signoff_agreement.read", "projects.signoff_agreement.accept"] as const : [])
    ]),
    reviewSession: null
  } as ReturnType<typeof useAuth>);
}

const allocation = { estimateId: "estimate-one", estimateVersion: 1, estimateReviewRoundId: "round-one", sourceLineItemKey: "ceiling-living" };
const mainLinePayments: NonNullable<SignoffPayments["mainLinePayments"]> = {
  state: "available", unallocatedPaidPaise: 0, unallocatedPendingPaise: 0,
  groups: [{ key: "ceiling", mainLineId: "ceiling", mainLineName: "Ceiling", totalPaise: 150000,
    allocatedPaidPaise: 0, pendingPaise: 0, paidPaise: 0, balancePaise: 150000, nextPaymentPaise: 150000, attribution: "complete",
    sources: [{ allocation, roomName: "Living room", totalPaise: 150000, allocatedPaidPaise: 0, pendingPaise: 0,
      eligiblePaise: 150000, nextPaymentPaise: 150000, orders: [{ id: "order-one", orderNumber: "WO-001" }] }] }]
};
async function expandLine(name = "Ceiling") {
  const label = await screen.findByText(name, { selector: "summary > strong" });
  fireEvent.click(label.closest("summary")!);
}
async function expandDetails(name: string | RegExp) {
  const label = await screen.findByText(name, { selector: "summary" });
  fireEvent.click(label);
}

const payment: SignoffPayments = {
  mainLinePayments,
  sourceDigest: "a".repeat(64),
  receiptSubmitted: true,
  totalPaise: 150000,
  paidPaise: 0,
  pendingPaise: 100000,
  outstandingPaise: 150000,
  canSubmit: false,
  needsAgreement: false,
  canReview: true,
  methods: [],
  items: [{ id: "receipt-one", amountPaise: 100000, method: "upi", paidOn: "2026-12-02",
    reference: "TEST-0001", status: "pending", fileName: "payment.png",
    submittedAt: "2026-12-02T08:00:00.000Z", decidedAt: null, reason: null }]
};

const eligibility: NonNullable<SignoffPayments["eligibility"]> = {
  state: "eligible", reason: null, awardedEligiblePaise: 150000, availableToSubmitPaise: 150000, roundOffPaise: 0,
  lines: [{ sourceLineItemKey: "ceiling-living", mainLineId: "ceiling", mainLineName: "Ceiling", roomName: "Living room",
    uomCode: "sqft", approvedQuantityMilliUnits: 100000, awardedQuantityMilliUnits: 50000,
    approvedLisnoPaise: 300000, eligibleLisnoPaise: 150000, orders: [{ id: "order-one", orderNumber: "WO-001" }] }]
};

describe("signoff receipt visibility and review", () => {
  it("shows a Designer only that the receipt was received", async () => {
    asRole("designer");
    vi.mocked(getSignoffPayments).mockResolvedValue(payment);
    renderWithQuery(<DesignerSignoffReceiptStatus projectId="project-one" />);
    expect(await screen.findByText("Payment receipt received.")).toHaveAttribute("role", "status");
    expect(screen.queryByText("TEST-0001")).not.toBeInTheDocument();
    expect(screen.queryByText(/₹/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /download receipt/i })).not.toBeInTheDocument();
  });

  it("keeps a pending receipt out of paid and refreshes balances after staff verification", async () => {
    asRole("finance_head");
    vi.mocked(getSignoffPayments).mockResolvedValue({ ...payment, items: payment.items.map(item => ({ ...item, agreementLinked: true })) });
    vi.mocked(decideSignoffReceipt).mockImplementation(async () => {
      const refreshed: SignoffPayments = {
        ...payment, paidPaise: 100000, pendingPaise: 0, outstandingPaise: 50000,
        items: payment.items.map(receipt => ({ ...receipt, status: "verified" }))
      };
      vi.mocked(getSignoffPayments).mockResolvedValue(refreshed);
      return refreshed.items[0]!;
    });
    renderWithQuery(<SignoffPaymentHistory projectId="project-one" staff />);
    const panel = within(await screen.findByRole("region", { name: "Payment details" }));
    expect(panel.getByText("Paid and verified").nextElementSibling).toHaveTextContent("₹0.00");
    expect(panel.getByText("Remaining approved project balance").nextElementSibling).toHaveTextContent("₹1,500.00");
    const user = userEvent.setup();
    await user.click(panel.getByRole("button", { name: "Verify payment" }));
    await user.click(screen.getByRole("checkbox", { name: /booking advance/ }));
    await user.click(within(screen.getByRole("dialog", { name: "Verify payment?" })).getByRole("button", { name: "Confirm verification" }));
    expect(await panel.findByText(/UPI · Verified/)).toBeVisible();
    expect(panel.getByText("Paid and verified").nextElementSibling).toHaveTextContent("₹1,000.00");
    expect(panel.getByText("Remaining approved project balance").nextElementSibling).toHaveTextContent("₹500.00");
    expect(decideSignoffReceipt).toHaveBeenCalledWith("project-one", "receipt-one", "verify", undefined, "booking_advance");
    expect(screen.getByRole("heading", { name: "Payment receipt verified" })).toBeVisible();
    expect(screen.queryByRole("dialog", { name: "Verify payment?" })).not.toBeInTheDocument();
  });

  it("keeps an actionable duplicate-credit error visible without disabling explicit review", async () => {
    asRole("finance_head");
    vi.mocked(getSignoffPayments).mockResolvedValue(payment);
    const message = "This transaction reference has already been credited to Lisno. Review the receipt before rejecting it and requesting corrected evidence.";
    vi.mocked(decideSignoffReceipt).mockRejectedValue(new ApiError(409, "DUPLICATE_PAYMENT_CREDIT", message));
    renderWithQuery(<SignoffPaymentHistory projectId="project-one" staff />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Verify payment" }));
    await user.click(screen.getByRole("button", { name: "Confirm verification" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(screen.getByRole("button", { name: "Confirm verification" })).toBeEnabled();
    expect(screen.queryByRole("heading", { name: "Payment receipt verified" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("button", { name: "Reject receipt" })).toBeEnabled();
    expect(screen.getByText("Paid and verified").nextElementSibling).toHaveTextContent("₹0.00");
  });

  it("verifies two installments independently and refreshes cumulative paid and pending amounts", async () => {
    asRole("finance_head");
    let current: SignoffPayments = { ...payment, pendingPaise: 60000, items: [
      { ...payment.items[0]!, amountPaise: 20000 },
      { ...payment.items[0]!, id: "receipt-two", reference: "TEST-0002", amountPaise: 40000 }
    ] };
    vi.mocked(getSignoffPayments).mockImplementation(async () => current);
    vi.mocked(decideSignoffReceipt).mockImplementation(async (_, id) => {
      const receipt = current.items.find(item => item.id === id)!;
      current = { ...current, paidPaise: current.paidPaise + receipt.amountPaise,
        pendingPaise: current.pendingPaise - receipt.amountPaise, outstandingPaise: current.outstandingPaise! - receipt.amountPaise,
        items: current.items.map(item => item.id === id ? { ...item, status: "verified" as const } : item) };
      return current.items.find(item => item.id === id)!;
    });
    renderWithQuery(<SignoffPaymentHistory projectId="project-one" staff />);
    const user = userEvent.setup();
    await screen.findAllByRole("button", { name: "Verify payment" });
    for (const expected of ["₹200.00", "₹600.00"]) {
      await user.click(screen.getAllByRole("button", { name: "Verify payment" })[0]!);
      await user.click(screen.getByRole("button", { name: "Confirm verification" }));
      await waitFor(() => expect(screen.getByText("Paid and verified").nextElementSibling).toHaveTextContent(expected));
    }
    expect(screen.queryByRole("button", { name: "Verify payment" })).not.toBeInTheDocument();
    expect(screen.getByText("Remaining approved project balance").nextElementSibling).toHaveTextContent("₹900.00");
  });

  it("does not celebrate receipt cancellation, rejection or failed verification", async () => {
    asRole("finance_head");
    vi.mocked(getSignoffPayments).mockResolvedValue(payment);
    vi.mocked(decideSignoffReceipt).mockClear();
    vi.mocked(decideSignoffReceipt).mockRejectedValueOnce(new Error("Unavailable"));
    const user = userEvent.setup();
    renderWithQuery(<SignoffPaymentHistory projectId="project-one" staff />);
    await user.click(await screen.findByRole("button", { name: "Verify payment" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(decideSignoffReceipt).not.toHaveBeenCalled();
    expect(screen.queryByRole("heading", { name: "Payment receipt verified" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Verify payment" }));
    await user.click(screen.getByRole("button", { name: "Confirm verification" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The receipt decision could not be saved.");
    expect(screen.queryByRole("heading", { name: "Payment receipt verified" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    vi.mocked(decideSignoffReceipt).mockResolvedValue({ ...payment.items[0]!, status: "rejected" });
    await user.click(screen.getByRole("button", { name: "Reject receipt" }));
    await user.type(screen.getByRole("textbox", { name: "Reason for rejection" }), "Receipt does not match transfer");
    await user.click(screen.getByRole("button", { name: "Confirm rejection" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(decideSignoffReceipt).toHaveBeenLastCalledWith("project-one", "receipt-one", "reject", "Receipt does not match transfer", undefined);
    expect(screen.queryByRole("heading", { name: "Payment receipt verified" })).not.toBeInTheDocument();
  });

  it("does not celebrate a pending verification after the acting session changes", async () => {
    asRole("finance_head");
    vi.mocked(getSignoffPayments).mockResolvedValue(payment);
    let resolve!: (receipt: SignoffPayments["items"][number]) => void;
    vi.mocked(decideSignoffReceipt).mockImplementation(() => new Promise(done => { resolve = done; }));
    function SessionReset() {
      const { clearMilestones } = useFeedback();
      return <button onClick={clearMilestones}>Change feedback session</button>;
    }
    renderWithQuery(<><SessionReset /><SignoffPaymentHistory projectId="project-one" staff /></>);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Verify payment" }));
    await user.click(screen.getByRole("button", { name: "Confirm verification" }));
    await waitFor(() => expect(resolve).toBeTypeOf("function"));
    // Reset the provider epoch while keeping the pending mutation mounted.
    fireEvent.click(screen.getByRole("button", { name: "Change feedback session", hidden: true }));
    await act(async () => resolve({ ...payment.items[0]!, status: "verified" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.queryByRole("heading", { name: "Payment receipt verified" })).not.toBeInTheDocument();
  });

  it("keeps verification successful when a post-save refresh fails", async () => {
    asRole("finance_head");
    vi.mocked(getSignoffPayments).mockResolvedValue(payment);
    vi.mocked(decideSignoffReceipt).mockResolvedValue({ ...payment.items[0]!, status: "verified" });
    renderWithQuery(<SignoffPaymentHistory projectId="project-one" staff />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Verify payment" }));
    const refresh = vi.spyOn(QueryClient.prototype, "invalidateQueries").mockRejectedValueOnce(new Error("Refresh failed"));
    onTestFinished(() => refresh.mockRestore());
    await user.click(screen.getByRole("button", { name: "Confirm verification" }));
    expect(await screen.findByText(/Receipt decision saved. Some payment details could not refresh/)).toBeVisible();
    expect(screen.getByRole("heading", { name: "Payment receipt verified" })).toBeVisible();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByText("The receipt decision could not be saved.")).not.toBeInTheDocument();
  });

  it("deduplicates verification replay and keeps separate receipt identities", async () => {
    asRole("finance_head");
    const second = { ...payment.items[0]!, id: "receipt-two", amountPaise: 17321, reference: "TEST-0002" };
    vi.mocked(getSignoffPayments).mockResolvedValue({ ...payment, items: [...payment.items, second] });
    vi.mocked(decideSignoffReceipt).mockImplementation(async (_, receiptId) => ({ ...payment.items[0]!, id: receiptId, status: "verified" }));
    renderWithQuery(<SignoffPaymentHistory projectId="project-one" staff />);
    const user = userEvent.setup();
    await screen.findAllByRole("button", { name: "Verify payment" });
    expect(screen.queryByRole("heading", { name: "Payment receipt verified" })).not.toBeInTheDocument();
    for (const index of [0, 0, 1]) {
      await user.click(screen.getAllByRole("button", { name: "Verify payment" })[index]!);
      await user.click(screen.getByRole("button", { name: "Confirm verification" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(screen.getAllByRole("heading", { name: "Payment receipt verified" })).toHaveLength(1);
    }
    expect(decideSignoffReceipt).toHaveBeenLastCalledWith("project-one", "receipt-two", "verify", undefined, "other");
    await user.click(screen.getByRole("button", { name: "Dismiss Payment receipt verified" }));
    expect(screen.getByRole("heading", { name: "Payment receipt verified" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Dismiss Payment receipt verified" }));
    expect(screen.queryByRole("heading", { name: "Payment receipt verified" })).not.toBeInTheDocument();
  });

  it.each(["client", "super_admin", "finance_head"] as const)("opens the same authenticated transaction screenshot for %s", async role => {
    asRole(role);
    vi.mocked(getSignoffPayments).mockResolvedValue(payment);
    vi.mocked(getReceiptFile).mockResolvedValue({ blob: new Blob(["screenshot"], { type: "image/png" }), filename: "payment.png" });
    const originalCreate = URL.createObjectURL;
    const originalRevoke = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn(() => "blob:synthetic-payment");
    URL.revokeObjectURL = vi.fn();
    try {
      renderWithQuery(<SignoffPaymentHistory projectId="project-one" staff={role !== "client"} />);
      const user = userEvent.setup();
      if (role === "client") await expandDetails(/Earlier project payments/);
      const trigger = await screen.findByRole("button", { name: "View receipt" });
      await user.click(trigger);
      const dialog = screen.getByRole("dialog", { name: "payment.png" });
      expect(await within(dialog).findByRole("img", { name: "payment.png" })).toHaveAttribute("src", "blob:synthetic-payment");
      expect(getReceiptFile).toHaveBeenCalledWith("project-one", "receipt-one", expect.any(AbortSignal));
      await user.keyboard("{Escape}");
      expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:synthetic-payment");
      expect(trigger).toHaveFocus();
    } finally {
      URL.createObjectURL = originalCreate;
      URL.revokeObjectURL = originalRevoke;
    }
  });

  it("lets a checkbox-signed Client upload a screenshot without loading an agreement", async () => {
    asRole("client");
    vi.mocked(getSignoffAgreement).mockClear();
    vi.mocked(submitSignoffReceipt).mockClear();
    vi.setSystemTime(new Date(2026, 11, 2, 12));
    onTestFinished(() => { vi.useRealTimers(); });
    const initial = { ...payment, eligibility, canSubmit: true, canReview: false, receiptSubmitted: false, pendingPaise: 0, items: [],
      methods: [{ id: "upi" as const, label: "UPI" }] };
    vi.mocked(getSignoffPayments).mockResolvedValue(initial);
    vi.mocked(submitSignoffReceipt).mockImplementation(async () => {
      vi.mocked(getSignoffPayments).mockResolvedValue({ ...payment, mainLinePayments: { ...mainLinePayments, groups: [{ ...mainLinePayments.groups[0]!, pendingPaise: 100000, nextPaymentPaise: 50000, sources: [{ ...mainLinePayments.groups[0]!.sources[0]!, pendingPaise: 100000, nextPaymentPaise: 50000 }] }] }, items: [{ ...payment.items[0]!, allocation }], eligibility: { ...eligibility, availableToSubmitPaise: 50000 }, canSubmit: true, canReview: false, methods: initial.methods });
      return payment.items[0]!;
    });
    renderWithQuery(<SignoffPaymentHistory projectId="project-one" />);
    const user = userEvent.setup();
    await expandLine();
    await user.selectOptions(await screen.findByRole("combobox", { name: "Payment mode" }), "upi");
    await user.type(screen.getByRole("spinbutton", { name: "Amount paid (₹)" }), "1000");
    await user.type(screen.getByRole("textbox", { name: "Transaction reference or UPI UTR" }), "TEST-0001");
    const screenshot = new File(["screenshot"], "payment.png", { type: "image/png" });
    await user.upload(screen.getByLabelText(/Transaction screenshot/), screenshot);
    const submitButton = screen.getByRole("button", { name: "Submit payment receipt" });
    expect(submitButton).toBeEnabled();
    const dateTrigger = screen.getByRole("button", { name: "Payment date" });
    expect(dateTrigger).toHaveTextContent("Select date");
    // JSDOM does not update native required-file validity for userEvent uploads.
    const form = submitButton.closest("form")!;
    fireEvent.submit(form);
    expect(dateTrigger).toHaveAccessibleDescription(/Select a payment date\./);
    expect(dateTrigger).toHaveAttribute("aria-invalid", "true");
    expect(submitSignoffReceipt).not.toHaveBeenCalled();

    await user.click(dateTrigger);
    const calendar = screen.getByRole("dialog", { name: "Choose payment date" });
    expect(within(calendar).getByRole("button", { name: "2 December 2026" })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(dateTrigger).toHaveTextContent("2 December 2026");
    expect(dateTrigger).toHaveFocus();
    expect(dateTrigger).not.toHaveAttribute("aria-invalid");
    const amountInput = screen.getByRole("spinbutton", { name: "Amount paid (₹)" });
    expect(amountInput).toHaveAttribute("max", "1500");
    fireEvent.change(amountInput, { target: { value: "1500.01" } });
    fireEvent.submit(form);
    expect(screen.getByRole("alert")).toHaveTextContent("exceeds the available payment limit");
    expect(submitSignoffReceipt).not.toHaveBeenCalled();
    fireEvent.change(amountInput, { target: { value: "1000" } });
    fireEvent.submit(form);
    expect(await screen.findByText(/UPI · Awaiting verification/)).toBeVisible();
    expect(await screen.findByText("Payment receipt submitted.")).toBeVisible();
    expect(dateTrigger).toHaveTextContent("Select date");
    expect(screen.getByRole("combobox", { name: "Payment mode" })).toHaveValue("");
    expect(screen.getByText("Balance to Lisno").nextElementSibling).toHaveTextContent("₹1,500.00");
    expect(submitSignoffReceipt).toHaveBeenCalledWith("project-one", screenshot, {
      amountPaise: "100000", method: "upi", paidOn: "2026-12-02", reference: "TEST-0001", sourceDigest: payment.sourceDigest, allocation: JSON.stringify(allocation)
    });
    expect(getSignoffAgreement).not.toHaveBeenCalled();
  });

  it("shows the agreement before additional payments when the current signed scope needs one", async () => {
    asRole("client");
    vi.mocked(getSignoffPayments).mockResolvedValue({ ...payment, eligibility, needsAgreement: true, canSubmit: false, canReview: false, items: [] });
    vi.mocked(getSignoffAgreement).mockResolvedValue({
      current: { id: "agreement-one", fileName: "Terms.pdf" },
      accepted: [],
      currentAccepted: false
    });
    renderWithQuery(<SignoffPaymentHistory projectId="project-one" />);
    const panel = within(await screen.findByRole("region", { name: "Payment details" }));
    expect(await panel.findByRole("checkbox", { name: /review and accept the terms/i })).toBeEnabled();
    expect(panel.queryByRole("button", { name: "Submit payment receipt" })).not.toBeInTheDocument();
  });
});

const breakdown = {
  available: true, hasPmc: true, pmcLisnoPayablePaise: 23001, pmcVendorPayablePaise: 172003,
  nonPmcLisnoPayablePaise: 126999, roundOffPaise: 0, additionalLisnoPayablePaise: 0,
  lisnoTotalPayablePaise: 150000, estimateReviewRoundId: "approved-round"
};

describe("approved PMC / Non-PMC client payment breakdown", () => {
  it("shows the approved estimate vendor amount once beside the separate Lisno collection", async () => {
    asRole("client");
    vi.mocked(getSignoffPayments).mockResolvedValue({ ...payment, paymentBreakdown: breakdown });
    renderWithQuery(<><PmcEstimatedVendorAmount projectId="mixed-project" /><SignoffPaymentHistory projectId="mixed-project" lisnoCollection /></>);
    const pmc = within(await screen.findByRole("region", { name: "PMC estimated vendor amount" }));
    expect(pmc.getByText("Estimated direct vendor amount").nextElementSibling).toHaveTextContent("₹1,720.03");
    expect(screen.getAllByText("₹1,720.03")).toHaveLength(1);
    expect(screen.getByText("Total to Lisno").nextElementSibling).toHaveTextContent("₹1,500.00");
    expect(pmc.getByText(/Actual payments follow/)).toBeVisible();
  });

  it("separates approved PMC vendor and Lisno amounts from Non-PMC without changing the collected total", async () => {
    asRole("client");
    vi.mocked(getSignoffPayments).mockResolvedValue({ ...payment, paymentBreakdown: breakdown });
    renderWithQuery(<SignoffPaymentHistory projectId="mixed-project" />);
    await expandDetails("Amount details");
    const pmc = within(await screen.findByRole("region", { name: "PMC payment breakdown" }));
    expect(pmc.getByText("Approved amount to Lisno").nextElementSibling).toHaveTextContent("₹230.01");
    expect(pmc.getByText("Payable directly to vendor").nextElementSibling).toHaveTextContent("₹1,720.03");
    const nonPmc = within(screen.getByRole("region", { name: "Non-PMC payment breakdown" }));
    expect(nonPmc.getByText("Approved amount to Lisno").nextElementSibling).toHaveTextContent("₹1,269.99");
    expect(screen.getByText("Total to Lisno").nextElementSibling).toHaveTextContent("₹1,500.00");
    expect(screen.getByText("Balance to Lisno").nextElementSibling).toHaveTextContent("₹1,500.00");
    expect(screen.getByText(/Earlier project payments/, { selector: "summary" })).toBeVisible();
    expect(screen.queryByText("Approved round-off")).not.toBeInTheDocument();
    expect(screen.queryByText(/Based on your approved estimation/)).not.toBeInTheDocument();
  });

  it("keeps the total and equal balance without repeating a Non-PMC-only amount", async () => {
    asRole("client");
    vi.mocked(getSignoffPayments).mockResolvedValue({ ...payment, paymentBreakdown: {
      ...breakdown, hasPmc: false, pmcLisnoPayablePaise: 0, pmcVendorPayablePaise: 0, nonPmcLisnoPayablePaise: 150000
    } });
    renderWithQuery(<SignoffPaymentHistory projectId="non-pmc-project" />);
    expect((await screen.findByText("Total to Lisno")).nextElementSibling).toHaveTextContent("₹1,500.00");
    expect(screen.getByText("Balance to Lisno").nextElementSibling).toHaveTextContent("₹1,500.00");
    expect(screen.queryByText("Amount details", { selector: "summary" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Non-PMC payment breakdown" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "PMC payment breakdown" })).not.toBeInTheDocument();
    expect(screen.queryByText("Payable directly to vendor")).not.toBeInTheDocument();
  });


  it("retains the staff Non-PMC breakdown while simplifying the Client view", async () => {
    asRole("finance_head");
    vi.mocked(getSignoffPayments).mockResolvedValue({ ...payment, paymentBreakdown: {
      ...breakdown, hasPmc: false, pmcLisnoPayablePaise: 0, pmcVendorPayablePaise: 0, nonPmcLisnoPayablePaise: 150000
    } });
    renderWithQuery(<SignoffPaymentHistory projectId="staff-project" staff />);
    expect(await screen.findByRole("region", { name: "Non-PMC payment breakdown" })).toHaveTextContent("₹1,500.00");
    expect(screen.getByText(/Based on your approved estimation/)).toBeVisible();
  });

  it("does not render a zero Non-PMC component in a PMC-only Client breakdown", async () => {
    asRole("client");
    vi.mocked(getSignoffPayments).mockResolvedValue({ ...payment, paymentBreakdown: {
      ...breakdown, pmcLisnoPayablePaise: 150000, nonPmcLisnoPayablePaise: 0
    } });
    renderWithQuery(<SignoffPaymentHistory projectId="pmc-only-project" lisnoCollection />);
    await expandDetails("Amount details");
    expect(screen.getByRole("region", { name: "PMC payment breakdown" })).toHaveTextContent("₹1,500.00");
    expect(screen.queryByRole("region", { name: "Non-PMC payment breakdown" })).not.toBeInTheDocument();
    expect(screen.queryByText("Payable directly to vendor")).not.toBeInTheDocument();
  });

  it.each([undefined, { ...breakdown, available: false, hasPmc: null, pmcLisnoPayablePaise: null,
    pmcVendorPayablePaise: null, nonPmcLisnoPayablePaise: null, lisnoTotalPayablePaise: null }])(
    "does not invent categories when the breakdown is unavailable", async paymentBreakdown => {
      asRole("client");
      vi.mocked(getSignoffPayments).mockResolvedValue({ ...payment, paymentBreakdown });
      renderWithQuery(<SignoffPaymentHistory projectId="unavailable-project" />);
      await expandDetails("Amount details");
      expect(await screen.findByText("PMC / Non-PMC breakdown unavailable.")).toHaveAttribute("role", "status");
      expect(screen.queryByRole("region", { name: "PMC payment breakdown" })).not.toBeInTheDocument();
      expect(screen.queryByRole("region", { name: "Non-PMC payment breakdown" })).not.toBeInTheDocument();
      expect(screen.getByText("Total to Lisno").nextElementSibling).toHaveTextContent("₹1,500.00");
    }
  );

  it("shows backend-approved rounding and addenda without deriving an allocation", async () => {
    asRole("client");
    vi.mocked(getSignoffPayments).mockResolvedValue({ ...payment, totalPaise: 151998, paymentBreakdown: {
      ...breakdown, roundOffPaise: -2, additionalLisnoPayablePaise: 2000, lisnoTotalPayablePaise: 151998
    } });
    renderWithQuery(<SignoffPaymentHistory projectId="adjusted-project" />);
    await expandDetails("Amount details");
    expect((await screen.findByText("Approved round-off")).nextElementSibling).toHaveTextContent("-₹0.02");
    expect(screen.getByText("Approved additional amount payable to Lisno").nextElementSibling).toHaveTextContent("₹20.00");
    expect(screen.getByText("Total to Lisno").nextElementSibling).toHaveTextContent("₹1,519.98");
  });
});

describe("awarded Main Line payment eligibility", () => {
  it.each([undefined, { ...eligibility, availableToSubmitPaise: -1 },
    { ...eligibility, availableToSubmitPaise: Number.MAX_SAFE_INTEGER + 1 },
    { ...eligibility, availableToSubmitPaise: 150001 },
    { ...eligibility, awardedEligiblePaise: null }])("fails closed when eligibility is missing or invalid (%j)", async value => {
    asRole("client");
    vi.mocked(getSignoffPayments).mockResolvedValue({ ...payment, eligibility: value, canSubmit: true });
    renderWithQuery(<SignoffPaymentHistory projectId="project-one" />);
    await screen.findByRole("region", { name: "Payment details" });
    expect(screen.queryByRole("button", { name: "Submit payment receipt" })).not.toBeInTheDocument();
    expect(screen.getByText(/Awarded payment eligibility is unavailable/)).toBeVisible();
    await expandDetails(/Earlier project payments/);
    expect(screen.getByText(/TEST-0001/)).toBeVisible();
  });

  it("keeps receipt review available while waiting for an award", async () => {
    asRole("finance_head");
    vi.mocked(getSignoffPayments).mockResolvedValue({ ...payment, eligibility: {
      state: "awaiting_award", reason: null, awardedEligiblePaise: 0, availableToSubmitPaise: 0, roundOffPaise: 0, lines: [] } });
    renderWithQuery(<SignoffPaymentHistory projectId="project-one" staff />);
    expect(await screen.findByText("Payments become available after a work order is awarded.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Verify payment" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Submit payment receipt" })).not.toBeInTheDocument();
  });

  it("keeps the staff awarded scope table and refreshes it from the server", async () => {
    asRole("finance_head");
    const unawarded = { ...eligibility.lines[0]!, sourceLineItemKey: "painting-kitchen", mainLineName: "Painting", roomName: "Kitchen", awardedQuantityMilliUnits: 0, orders: [], approvedLisnoPaise: 270000, eligibleLisnoPaise: 0 };
    const initial = { ...payment, canSubmit: true, eligibility: { ...eligibility, availableToSubmitPaise: 50000, lines: [...eligibility.lines, unawarded] } };
    vi.mocked(getSignoffPayments).mockResolvedValue(initial);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    renderWithQuery(<QueryClientProvider client={client}><SignoffPaymentHistory projectId="project-one" staff /></QueryClientProvider>);
    const scope = within(await screen.findByRole("region", { name: "Awarded Main Lines" }));
    expect(scope.getByRole("rowheader", { name: "Ceiling Living room" })).toBeVisible();
    expect(scope.queryByText("Painting")).not.toBeInTheDocument();
    expect(scope.getByText("50 / 100 sqft")).toBeVisible();
    expect(scope.getByText("Available to pay now").nextElementSibling).toHaveTextContent("₹500.00");

    vi.mocked(getSignoffPayments).mockResolvedValue({ ...initial, eligibility: { ...eligibility, awardedEligiblePaise: 420000, availableToSubmitPaise: 320000,
      lines: [...eligibility.lines, { ...unawarded, awardedQuantityMilliUnits: 100000, eligibleLisnoPaise: 270000, orders: [{ id: "order-two", orderNumber: "WO-002" }] }] } });
    await act(async () => { await client.invalidateQueries({ queryKey: ["signoff-payments", "project-one"] }); });
    expect(await scope.findByRole("rowheader", { name: "Painting Kitchen" })).toBeVisible();
    expect(scope.getByText("Available to pay now").nextElementSibling).toHaveTextContent("₹3,200.00");
  });
});

describe("compact Main Line collection panels", () => {
  const source = mainLinePayments.groups[0]!.sources[0]!;
  const group = mainLinePayments.groups[0]!;
  function clientData(overrides: Partial<SignoffPayments> = {}): SignoffPayments {
    return { ...payment, eligibility, mainLinePayments, canSubmit: true, canReview: false, pendingPaise: 0,
      receiptSubmitted: false, items: [], methods: [{ id: "upi", label: "UPI" }], ...overrides };
  }

  it("keeps another installment available after a verified receipt while reserving pending amounts", async () => {
    asRole("client");
    const projection = { ...mainLinePayments, groups: [{ ...group, paidPaise: 40000, allocatedPaidPaise: 40000,
      pendingPaise: 20000, balancePaise: 110000, nextPaymentPaise: 90000,
      sources: [{ ...source, allocatedPaidPaise: 40000, pendingPaise: 20000, nextPaymentPaise: 90000 }] }] };
    vi.mocked(getSignoffPayments).mockResolvedValue(clientData({ mainLinePayments: projection,
      paidPaise: 40000, pendingPaise: 20000, outstandingPaise: 110000, receiptSubmitted: true,
      eligibility: { ...eligibility, availableToSubmitPaise: 90000 },
      items: [{ ...payment.items[0]!, allocation, status: "verified", amountPaise: 40000 }] }));
    renderWithQuery(<SignoffPaymentHistory projectId="project-one" />);
    await expandLine();
    expect(screen.getByText("Next payment amount").nextElementSibling).toHaveTextContent("₹900.00");
    expect(screen.getByRole("spinbutton", { name: "Amount paid (₹)" })).toHaveAttribute("max", "900");
    expect(screen.getByRole("button", { name: "Submit payment receipt" })).toBeVisible();
  });

  it("starts collapsed and uses backend group totals with an explicit source choice that resets the form", async () => {
    asRole("client");
    const second = { ...source, allocation: { ...allocation, sourceLineItemKey: "ceiling-kitchen" }, roomName: "Kitchen",
      totalPaise: 90000, eligiblePaise: 40000, nextPaymentPaise: 40000 };
    const projection = { ...mainLinePayments, groups: [{ ...group, totalPaise: 240000, balancePaise: 240000,
      nextPaymentPaise: 150000, sources: [source, second] }] };
    vi.mocked(getSignoffPayments).mockResolvedValue(clientData({ mainLinePayments: projection, totalPaise: 240000, outstandingPaise: 240000 }));
    renderWithQuery(<SignoffPaymentHistory projectId="project-one" />);
    const title = await screen.findByText("Ceiling", { selector: "summary > strong" });
    expect(title.closest("details")).not.toHaveAttribute("open");
    expect(screen.queryByRole("combobox", { name: "Payment mode" })).not.toBeInTheDocument();
    fireEvent.click(title.closest("summary")!);
    const line = within(title.closest("details")!);
    expect(line.getByText("Total amount").nextElementSibling).toHaveTextContent("₹2,400.00");
    expect(line.getByText("Next payment amount").nextElementSibling).toHaveTextContent("₹1,500.00");
    const user = userEvent.setup();
    const scope = line.getByRole("combobox", { name: "Room / scope" });
    expect(scope).toHaveValue("");
    expect(line.queryByRole("button", { name: "Submit payment receipt" })).not.toBeInTheDocument();
    await user.selectOptions(scope, screen.getByRole("option", { name: "Living room" }));
    await user.type(line.getByRole("spinbutton", { name: "Amount paid (₹)" }), "100");
    await user.selectOptions(scope, screen.getByRole("option", { name: "Kitchen" }));
    expect(line.getByRole("spinbutton", { name: "Amount paid (₹)" })).toHaveValue(null);
    expect(line.getByRole("spinbutton", { name: "Amount paid (₹)" })).toHaveAttribute("max", "400");
  });

  it("keeps same-name Main Lines separate and historical amounts unallocated", async () => {
    asRole("client");
    const second = { ...group, key: "different-ceiling", mainLineId: "different-ceiling", totalPaise: 80000, balancePaise: null,
      paidPaise: null, attribution: "unallocated" as const, sources: [{ ...source, allocation: { ...allocation, sourceLineItemKey: "other-line" } }] };
    vi.mocked(getSignoffPayments).mockResolvedValue(clientData({ paidPaise: 10000, outstandingPaise: 220000,
      items: [{ ...payment.items[0]!, status: "verified", amountPaise: 10000 }],
      mainLinePayments: { ...mainLinePayments, unallocatedPaidPaise: 10000, groups: [{ ...group, paidPaise: null, balancePaise: null, attribution: "unallocated" }, second] } }));
    renderWithQuery(<SignoffPaymentHistory projectId="project-one" />);
    const names = await screen.findAllByText("Ceiling", { selector: "summary > strong" });
    expect(names).toHaveLength(2);
    for (const name of names) {
      fireEvent.click(name.closest("summary")!);
      const line = within(name.closest("details")!);
      expect(line.getByText("Paid").nextElementSibling).toHaveTextContent("Not allocated");
      expect(line.getAllByText("Balance").at(-1)?.nextElementSibling).toHaveTextContent("Not allocated");
      expect(line.queryByText(/TEST-0001/)).not.toBeInTheDocument();
    }
    expect(screen.getByText(/Earlier project payments are not allocated/)).toBeVisible();
    await expandDetails(/Earlier project payments/);
    expect(screen.getByText(/TEST-0001/)).toBeVisible();
  });

  it.each([undefined, { ...mainLinePayments, state: "unavailable" as const },
    { ...mainLinePayments, groups: null } as unknown as SignoffPayments["mainLinePayments"]])("locks absent or incompatible source summaries", async mainLinePayments => {
    asRole("client");
    vi.mocked(getSignoffPayments).mockResolvedValue(clientData({ mainLinePayments }));
    renderWithQuery(<SignoffPaymentHistory projectId="project-one" />);
    expect(await screen.findByText(/Main Line payment details are unavailable/)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Submit payment receipt" })).not.toBeInTheDocument();
  });


  it("prioritizes missing data over the award lock and retries the real payment query", async () => {
    asRole("client");
    const awaiting = { ...eligibility, state: "awaiting_award" as const, availableToSubmitPaise: 0, awardedEligiblePaise: 0 };
    const plainBreakdown = { ...breakdown, hasPmc: false, pmcLisnoPayablePaise: 0, pmcVendorPayablePaise: 0, nonPmcLisnoPayablePaise: 150000 };
    vi.mocked(getSignoffPayments).mockResolvedValue(clientData({ eligibility: awaiting, mainLinePayments: undefined, paymentBreakdown: plainBreakdown }));
    renderWithQuery(<SignoffPaymentHistory projectId="retry-project" />);
    const retry = await screen.findByRole("button", { name: "Retry payment details" });
    expect(within(screen.getByRole("region", { name: "Payment details" })).getAllByRole("status")).toHaveLength(1);
    expect(screen.queryByText("Payments become available after a work order is awarded.")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Submit payment receipt" })).not.toBeInTheDocument();
    vi.mocked(getSignoffPayments).mockResolvedValue(clientData({ eligibility: awaiting, paymentBreakdown: plainBreakdown, mainLinePayments: {
      ...mainLinePayments, groups: [{ ...group, nextPaymentPaise: 0, sources: [{ ...source, eligiblePaise: 0, nextPaymentPaise: 0, orders: [] }] }]
    } }));
    fireEvent.click(retry);
    expect(await screen.findByText("Payments become available after a work order is awarded.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Retry payment details" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Main Line payment details are unavailable/)).not.toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Payment details" })).getAllByRole("status")).toHaveLength(1);
  });

  it("shows all approved room scope but keeps unawarded work locked", async () => {
    asRole("client");
    vi.mocked(getSignoffPayments).mockResolvedValue(clientData({ eligibility: { ...eligibility, state: "awaiting_award", availableToSubmitPaise: 0, awardedEligiblePaise: 0 },
      mainLinePayments: { ...mainLinePayments, groups: [{ ...group, nextPaymentPaise: 0, sources: [{ ...source, eligiblePaise: 0, nextPaymentPaise: 0, orders: [] }] }] } }));
    renderWithQuery(<SignoffPaymentHistory projectId="project-one" />);
    await expandLine();
    expect(screen.getByText("Payments become available after a work order is awarded.")).toBeVisible();
    expect(screen.queryByText("Payment is available after this work is awarded.")).not.toBeInTheDocument();
    expect(screen.queryByText(/Main Line payment details are unavailable/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retry payment details" })).not.toBeInTheDocument();
    expect(screen.getByText("Total amount").nextElementSibling).toHaveTextContent("₹1,500.00");
    expect(screen.getByText("Next payment amount").nextElementSibling).toHaveTextContent("₹0.00");
    expect(screen.queryByRole("button", { name: "Submit payment receipt" })).not.toBeInTheDocument();
  });
  it("submits the selected source identity and keeps the server rejection visible after stale capacity refresh", async () => {
    asRole("client");
    vi.setSystemTime(new Date(2026, 11, 2, 12));
    onTestFinished(() => { vi.useRealTimers(); });
    const secondAllocation = { ...allocation, sourceLineItemKey: "ceiling-kitchen" };
    const second = { ...source, allocation: secondAllocation, roomName: "Kitchen", eligiblePaise: 40000, nextPaymentPaise: 40000 };
    const initial = clientData({ mainLinePayments: { ...mainLinePayments, groups: [{ ...group, sources: [source, second] }] } });
    vi.mocked(getSignoffPayments).mockResolvedValue(initial);
    vi.mocked(submitSignoffReceipt).mockClear();
    vi.mocked(submitSignoffReceipt).mockImplementation(async () => {
      vi.mocked(getSignoffPayments).mockResolvedValue({ ...initial, mainLinePayments: { ...mainLinePayments,
        groups: [{ ...group, nextPaymentPaise: 0, sources: [source, { ...second, nextPaymentPaise: 0 }] }] } });
      throw new ApiError(409, "PAYMENT_SOURCE_CAPACITY_CHANGED", "The selected work payment limit changed. Refresh payment details.");
    });
    renderWithQuery(<SignoffPaymentHistory projectId="project-one" />);
    await expandLine();
    const user = userEvent.setup();
    await user.selectOptions(screen.getByRole("combobox", { name: "Room / scope" }), screen.getByRole("option", { name: "Kitchen" }));
    await user.selectOptions(screen.getByRole("combobox", { name: "Payment mode" }), "upi");
    await user.type(screen.getByRole("spinbutton", { name: "Amount paid (₹)" }), "100");
    await user.type(screen.getByRole("textbox", { name: "Transaction reference or UPI UTR" }), "SOURCE-0002");
    const file = new File(["receipt"], "source.png", { type: "image/png" });
    await user.upload(screen.getByLabelText(/Transaction screenshot/), file);
    await user.click(screen.getByRole("button", { name: "Payment date" }));
    await user.click(within(screen.getByRole("dialog", { name: "Choose payment date" })).getByRole("button", { name: "2 December 2026" }));
    fireEvent.submit(screen.getByRole("button", { name: "Submit payment receipt" }).closest("form")!);
    expect(await screen.findByRole("alert")).toHaveTextContent("The selected work payment limit changed");
    await waitFor(() => expect(screen.queryByRole("button", { name: "Submit payment receipt" })).not.toBeInTheDocument());
    expect(submitSignoffReceipt).toHaveBeenCalledWith("project-one", file, expect.objectContaining({ allocation: JSON.stringify(secondAllocation), amountPaise: "10000" }));
  });

});
