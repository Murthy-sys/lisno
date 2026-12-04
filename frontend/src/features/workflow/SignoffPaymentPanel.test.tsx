import { fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { useAuth } from "../../auth/AuthProvider";
import { authorizationFor } from "../../test/authFixtures";
import { renderWithQuery } from "../../test/render";
import { decideSignoffReceipt, getReceiptFile, getSignoffAgreement, getSignoffPayments, submitSignoffReceipt, type SignoffPayments } from "./designSignoffEvidenceApi";
import { DesignerSignoffReceiptStatus, SignoffPaymentHistory } from "./SignoffPaymentPanel";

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

const payment: SignoffPayments = {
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
    vi.mocked(getSignoffPayments).mockResolvedValue(payment);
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
    expect(panel.getByText("Outstanding").nextElementSibling).toHaveTextContent("₹1,500.00");
    const user = userEvent.setup();
    await user.click(panel.getByRole("button", { name: "Verify payment" }));
    await user.click(within(screen.getByRole("dialog", { name: "Verify payment?" })).getByRole("button", { name: "Confirm verification" }));
    expect(await panel.findByText(/UPI · Verified/)).toBeVisible();
    expect(panel.getByText("Paid and verified").nextElementSibling).toHaveTextContent("₹1,000.00");
    expect(panel.getByText("Outstanding").nextElementSibling).toHaveTextContent("₹500.00");
    expect(decideSignoffReceipt).toHaveBeenCalledWith("project-one", "receipt-one", "verify", undefined);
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
    const initial = { ...payment, canSubmit: true, canReview: false, receiptSubmitted: false, pendingPaise: 0, items: [],
      methods: [{ id: "upi" as const, label: "UPI" }] };
    vi.mocked(getSignoffPayments).mockResolvedValue(initial);
    vi.mocked(submitSignoffReceipt).mockImplementation(async () => {
      vi.mocked(getSignoffPayments).mockResolvedValue({ ...payment, canSubmit: true, canReview: false, methods: initial.methods });
      return payment.items[0]!;
    });
    renderWithQuery(<SignoffPaymentHistory projectId="project-one" />);
    const user = userEvent.setup();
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
    fireEvent.submit(form);
    expect(await screen.findByText(/UPI · Awaiting verification/)).toBeVisible();
    expect(await screen.findByText("Payment receipt submitted.")).toBeVisible();
    expect(dateTrigger).toHaveTextContent("Select date");
    expect(screen.getByRole("combobox", { name: "Payment mode" })).toHaveValue("");
    expect(screen.getByText("Outstanding").nextElementSibling).toHaveTextContent("₹1,500.00");
    expect(submitSignoffReceipt).toHaveBeenCalledWith("project-one", screenshot, {
      amountPaise: "100000", method: "upi", paidOn: "2026-12-02", reference: "TEST-0001", sourceDigest: payment.sourceDigest
    });
    expect(getSignoffAgreement).not.toHaveBeenCalled();
  });

  it("shows the agreement before additional payments when the current signed scope needs one", async () => {
    asRole("client");
    vi.mocked(getSignoffPayments).mockResolvedValue({ ...payment, needsAgreement: true, canSubmit: false, canReview: false, items: [] });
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
