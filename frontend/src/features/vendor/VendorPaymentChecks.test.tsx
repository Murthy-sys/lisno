import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { beforeEach, expect, it, vi } from "vitest";
import { renderWithQuery } from "../../test/render";
import { server } from "../../test/server";
import { VendorPaymentChecks } from "./VendorPaymentChecks";
import { vendorPaymentWorkspaceFixture } from "./vendorPaymentRequestFixtures";
import type { VendorPaymentCheck } from "./vendorPaymentChecksApi";
const auth = vi.hoisted(() => ({ id: "actor", vendorId: "vendor-one", permissions: ["vendor.payments.read", "vendor.payments.acknowledge", "pmc.payments.acknowledge"] }));
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => ({ user: { id: auth.id, vendorId: auth.vendorId, role: "vendor" }, authorization: { role: "vendor", permissions: auth.permissions } }) }));
const base: VendorPaymentCheck = { id: "transaction-one", source: "lisno", payer: "lisno", projectId: "project-one", projectName: "Oak home", orderId: "order-one", orderNumber: "PO-1", vendorId: "vendor-one", amountPaise: 123456, paidAt: "2026-12-06T10:00:00Z", recordedAt: "2026-12-06T11:00:00Z", method: "bank_transfer", reference: "BANK-001", milestones: [{ id: "advance", name: "Advance", amountPaise: 123456 }], status: "pending", acknowledgedAt: null, canAcknowledge: true, blockers: [], evidence: [], pmc: null };
let rows: VendorPaymentCheck[];
let queries: URL[];
beforeEach(() => {
  auth.id = "actor"; auth.vendorId = "vendor-one"; auth.permissions = ["vendor.payments.read", "vendor.payments.acknowledge", "pmc.payments.acknowledge"];
  rows = [structuredClone(base)]; queries = [];
  server.use(http.get("/api/v1/vendor/payment-requests", () => HttpResponse.json({ data: { summary: { approvedTotalPaise: 0, paidPaise: 0, balancePaise: 0 }, orders: [], requests: [] } })));
  server.use(http.get("/api/v1/vendor/payment-checks", ({ request }) => { const url = new URL(request.url); queries.push(url); const status = url.searchParams.get("status"); const items = rows.filter(row => status === "all" || row.status === status); return HttpResponse.json({ data: { items, total: items.length, limit: 20, offset: 0 } }); }));
});
it("renders actual mixed payer amounts and requires explicit confirmation before acknowledging Lisno payment", async () => {
  rows.push({ ...base, id: "receipt-two", projectName: "Pine home", source: "pmc", payer: "client", reference: "UPI-002", amountPaise: 987600, pmc: { requestId: "request-two", expectedVersion: 3, expectedRequestVersion: 7 } });
  let posted: unknown;
  server.use(http.post("/api/v1/vendor/payment-checks/transaction-one/acknowledge", async ({ request }) => { posted = await request.json(); rows[0] = { ...rows[0], status: "acknowledged", canAcknowledge: false, acknowledgedAt: "2026-12-07T10:00:00Z" }; return HttpResponse.json({ data: rows[0] }); }));
  const user = userEvent.setup(); renderWithQuery(<VendorPaymentChecks />);
  expect(await screen.findByText("Oak home")).toBeVisible(); expect(screen.getByText("Pine home")).toBeVisible();
  expect(screen.getByText("Client")).toBeVisible(); expect(screen.getByText("Lisno")).toBeVisible();
  expect(screen.getByText("₹1,234.56")).toBeVisible(); expect(screen.getByText("₹9,876.00")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Check payment BANK-001" }));
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.getByRole("button", { name: "Acknowledge payment received" })).toBeDisabled();
  await user.click(dialog.getByRole("checkbox")); await user.click(dialog.getByRole("button", { name: "Acknowledge payment received" }));
  expect(await screen.findByText("Payment receipt acknowledged.")).toBeVisible();
  expect(posted).toEqual({ idempotencyKey: expect.any(String) });
  await waitFor(() => expect(screen.queryByRole("button", { name: "Check payment BANK-001" })).not.toBeInTheDocument());
  expect(queries.length).toBeGreaterThan(1);
});
it("dispatches PMC acknowledgements with approved source versions", async () => {
  rows = [{ ...base, id: "receipt-two", source: "pmc", payer: "client", pmc: { requestId: "request-two", expectedVersion: 3, expectedRequestVersion: 7 } }];
  let posted: unknown;
  server.use(http.post("/api/v1/vendor/pmc-payments/receipts/receipt-two/acknowledge", async ({ request }) => { posted = await request.json(); rows = []; return HttpResponse.json({ data: {} }); }));
  const user = userEvent.setup(); renderWithQuery(<VendorPaymentChecks />);
  await user.click(await screen.findByRole("button", { name: "Check payment BANK-001" })); await user.click(screen.getByRole("checkbox")); await user.click(screen.getByRole("button", { name: "Acknowledge payment received" }));
  await waitFor(() => expect(posted).toEqual({ expectedVersion: 3, expectedRequestVersion: 7, idempotencyKey: expect.any(String) }));
});
it("filters history server-side and hides actions for reversed or unavailable payments", async () => {
  rows = [{ ...base, status: "reversed", canAcknowledge: false, blockers: [{ code: "reversed", message: "Payment reversed." }] }];
  const user = userEvent.setup(); renderWithQuery(<VendorPaymentChecks />);
  expect(await screen.findByText("Payment reversed.")).toBeVisible(); expect(screen.queryByRole("button", { name: /Check payment BANK/ })).not.toBeInTheDocument();
  await user.selectOptions(screen.getByRole("combobox", { name: "Show" }), "pending"); expect(await screen.findByText("No payments awaiting acknowledgement.")).toBeVisible();
  expect(queries.at(-1)?.searchParams.get("status")).toBe("pending"); expect(queries.at(-1)?.searchParams.get("offset")).toBe("0");
});
it("blocks acknowledgement and evidence after a failed background refresh", async () => {
  const user = userEvent.setup(); renderWithQuery(<VendorPaymentChecks />);
  await user.click(await screen.findByRole("button", { name: "Check payment BANK-001" })); await user.click(screen.getByRole("checkbox"));
  server.use(http.get("/api/v1/vendor/payment-checks", () => HttpResponse.json({ error: { code: "UNAVAILABLE", message: "Payments unavailable" } }, { status: 503 })));
  await user.click(screen.getByRole("button", { name: "Refresh payments" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Payments unavailable"); expect(screen.getByRole("button", { name: "Acknowledge payment received" })).toBeDisabled();
});
it("does not expose mismatched vendor data", async () => {
  rows = [{ ...base, vendorId: "other-vendor" }]; renderWithQuery(<VendorPaymentChecks />);
  expect(await screen.findByRole("alert")).toHaveTextContent("not available to your account"); expect(screen.queryByText("Oak home")).not.toBeInTheDocument();
});
it("does not fetch without read access", async () => {
  auth.permissions = []; renderWithQuery(<VendorPaymentChecks />); expect(screen.queryByRole("heading", { name: "Payment checks" })).not.toBeInTheDocument(); expect(queries).toHaveLength(0);
});
it("requires refresh and renewed confirmation after a stale acknowledgement conflict", async () => {
  let writes = 0;
  server.use(http.post("/api/v1/vendor/payment-checks/transaction-one/acknowledge", () => { writes++; return HttpResponse.json({ error: { code: "STALE", message: "Payment changed" } }, { status: 409 }); }));
  const user = userEvent.setup(); renderWithQuery(<VendorPaymentChecks />);
  await user.click(await screen.findByRole("button", { name: "Check payment BANK-001" })); await user.click(screen.getByRole("checkbox")); await user.click(screen.getByRole("button", { name: "Acknowledge payment received" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Payment changed");
  expect(screen.getByRole("button", { name: "Acknowledge payment received" })).toBeDisabled(); expect(screen.getByRole("checkbox")).not.toBeChecked(); expect(writes).toBe(1);
  rows = [{ ...base, status: "reversed", canAcknowledge: false }];
  await user.click(screen.getByRole("button", { name: "Refresh payment" }));
  expect(await screen.findByText(/This payment changed/)).toBeVisible(); expect(screen.getByRole("button", { name: "Acknowledge payment received" })).toBeDisabled();
});
it("keeps receipt evidence behind its authenticated endpoint and reports failed access", async () => {
  rows[0].evidence = [{ id: "evidence-one", fileName: "bank-proof.png", mimeType: "image/png" }];
  let evidenceReads = 0;
  server.use(http.get("/api/v1/vendor/payment-checks/transaction-one/evidence/evidence-one/file", () => { evidenceReads++; return HttpResponse.json({ error: { code: "DENIED", message: "Receipt access denied" } }, { status: 403 }); }));
  const user = userEvent.setup(); renderWithQuery(<VendorPaymentChecks />);
  await user.click(await screen.findByText("Transaction evidence (1)"));
  await user.click(screen.getByRole("button", { name: "View bank-proof.png" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Receipt access denied"); expect(evidenceReads).toBe(1); expect(screen.queryByRole("img")).not.toBeInTheDocument();
});
it("hides acknowledgement controls without the source-specific permission", async () => {
  auth.permissions = ["vendor.payments.read", "pmc.payments.acknowledge"];
  renderWithQuery(<VendorPaymentChecks />); await screen.findByText("Oak home");
  expect(screen.queryByRole("button", { name: "Check payment BANK-001" })).not.toBeInTheDocument();
});
it("previews protected receipt bytes and revokes the object URL on close", async () => {
  const create = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:payment-receipt");
  const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  rows[0].evidence = [{ id: "evidence-one", fileName: "bank-proof.png", mimeType: "image/png" }];
  server.use(http.get("/api/v1/vendor/payment-checks/transaction-one/evidence/evidence-one/file", () => new HttpResponse(new Uint8Array([137, 80, 78, 71]), { headers: { "content-type": "image/png" } })));
  try {
    const user = userEvent.setup(); renderWithQuery(<VendorPaymentChecks />);
    await user.click(await screen.findByText("Transaction evidence (1)")); await user.click(screen.getByRole("button", { name: "View bank-proof.png" }));
    expect(await screen.findByRole("img", { name: "Receipt BANK-001" })).toHaveAttribute("src", "blob:payment-receipt");
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Close bank-proof.png" }));
    await waitFor(() => expect(revoke).toHaveBeenCalledWith("blob:payment-receipt")); expect(create).toHaveBeenCalledOnce();
  } finally { create.mockRestore(); revoke.mockRestore(); }
});
it("requests the next server page and resets pagination when the filter changes", async () => {
  server.use(http.get("/api/v1/vendor/payment-checks", ({ request }) => {
    const url = new URL(request.url); queries.push(url); const offset = Number(url.searchParams.get("offset"));
    return HttpResponse.json({ data: { items: [{ ...base, projectName: offset ? "Second page home" : "First page home" }], total: 21, limit: 20, offset } });
  }));
  const user = userEvent.setup(); renderWithQuery(<VendorPaymentChecks />);
  await screen.findByText("First page home"); await user.click(screen.getByRole("button", { name: "Next payments" }));
  expect(await screen.findByText("Second page home")).toBeVisible(); expect(queries.at(-1)?.searchParams.get("offset")).toBe("20");
  await user.selectOptions(screen.getByRole("combobox", { name: "Show" }), "acknowledged"); await screen.findByText("First page home");
  expect(queries.at(-1)?.searchParams.get("offset")).toBe("0"); expect(queries.at(-1)?.searchParams.get("status")).toBe("acknowledged");
});

it("shows complete server summaries independently of the visible page and filters", async () => {
  server.use(http.get("/api/v1/vendor/payment-checks", ({ request }) => {
    queries.push(new URL(request.url));
    return HttpResponse.json({ data: { items: [base], total: 41, limit: 20, offset: 0, summary: { totalAmountPaise: 9876543, acknowledged: 25, pending: 16 } } });
  }));
  const user = userEvent.setup(); renderWithQuery(<VendorPaymentChecks />);
  await screen.findByText("Oak home");
  const summary = within(screen.getByText("Receipt total").closest("dl")!);
  expect(summary.getByText("₹98,765.43")).toBeVisible();
  expect(summary.getByText("25")).toBeVisible(); expect(summary.getByText("16")).toBeVisible();
  expect(screen.getByText("Page 1 of 3")).toBeVisible();
  await user.selectOptions(screen.getByRole("combobox", { name: "Show" }), "pending");
  await waitFor(() => expect(queries.at(-1)?.searchParams.get("status")).toBe("pending"));
  expect(summary.getByText("₹98,765.43")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Next payments" }));
  await waitFor(() => expect(queries.at(-1)?.searchParams.get("offset")).toBe("20"));
  expect(summary.getByText("₹98,765.43")).toBeVisible();
  await user.type(screen.getByRole("searchbox", { name: "Search payments" }), "Oak");
  await waitFor(() => expect(queries.at(-1)?.searchParams.get("search")).toBe("Oak"));
  expect(summary.getByText("₹98,765.43")).toBeVisible();
  expect(screen.getAllByRole("columnheader").map(item => item.textContent)).toEqual(["Project / order", "Paid by", "Payment Details", "Amount", "Status", "Action"]);
});

it("does not manufacture summary values when an older response omits them", async () => {
  renderWithQuery(<VendorPaymentChecks />); await screen.findByText("Oak home");
  expect(screen.getAllByText("Unavailable")).toHaveLength(3);
  expect(screen.getByText("1 payment")).toBeVisible();
});

it("searches on the server and resets the current page", async () => {
  server.use(http.get("/api/v1/vendor/payment-checks", ({ request }) => {
    const url = new URL(request.url); queries.push(url);
    const search = url.searchParams.get("search");
    return HttpResponse.json({ data: { items: search ? [] : [base], total: search ? 0 : 41, limit: 20, offset: Number(url.searchParams.get("offset")) } });
  }));
  const user = userEvent.setup(); renderWithQuery(<VendorPaymentChecks />);
  await screen.findByText("Oak home"); await user.click(screen.getByRole("button", { name: "Next payments" }));
  await waitFor(() => expect(screen.getByText("Page 2 of 3")).toBeVisible());
  await user.type(screen.getByRole("searchbox", { name: "Search payments" }), "Oak[[2]");
  await waitFor(() => expect(queries.at(-1)?.searchParams.get("search")).toBe("Oak[2]"));
  expect(queries.at(-1)?.searchParams.get("offset")).toBe("0");
  expect(await screen.findByText("No payments match your search.")).toBeVisible();
  expect(screen.getByText("Page 0 of 0")).toBeVisible();
});

it("opens acknowledged payment details without exposing acknowledgement controls", async () => {
  rows = [{ ...base, status: "acknowledged", canAcknowledge: false, acknowledgedAt: "2026-12-07T10:00:00Z" }];
  const user = userEvent.setup(); renderWithQuery(<VendorPaymentChecks />);
  await user.click(await screen.findByRole("button", { name: "View details for payment BANK-001" }));
  const dialog = within(screen.getByRole("dialog", { name: "Payment details" }));
  expect(dialog.getByText("Advance: ₹1,234.56")).toBeVisible();
  expect(dialog.queryByRole("checkbox")).not.toBeInTheDocument();
  expect(dialog.queryByRole("button", { name: "Acknowledge payment received" })).not.toBeInTheDocument();
  expect(screen.getByRole("searchbox", { name: "Search payments" })).toBeDisabled();
  expect(screen.getByRole("combobox", { name: "Show" })).toBeDisabled();
  await user.click(dialog.getByRole("button", { name: /^Close$/ }));
  expect(screen.getByRole("searchbox", { name: "Search payments" })).toBeEnabled();
});

it("removes protected evidence from read-only details after refresh fails", async () => {
  rows = [{ ...base, status: "acknowledged", canAcknowledge: false, acknowledgedAt: "2026-12-07T10:00:00Z", evidence: [{ id: "evidence-one", fileName: "bank-proof.png", mimeType: "image/png" }] }];
  const user = userEvent.setup(); renderWithQuery(<VendorPaymentChecks />);
  await user.click(await screen.findByRole("button", { name: "View details for payment BANK-001" }));
  const dialog = within(screen.getByRole("dialog", { name: "Payment details" }));
  expect(dialog.getByRole("button", { name: "View bank-proof.png" })).toBeVisible();
  server.use(http.get("/api/v1/vendor/payment-checks", () => HttpResponse.json({ error: { code: "UNAVAILABLE", message: "Payments unavailable" } }, { status: 503 })));
  await user.click(screen.getByRole("button", { name: "Refresh payments" }));
  await screen.findByRole("alert");
  expect(dialog.queryByRole("button", { name: "View bank-proof.png" })).not.toBeInTheDocument();
  expect(dialog.getByRole("button", { name: "Refresh payment" })).toBeVisible();
});

it("blocks stale read-only evidence when the selected payment changes", async () => {
  rows = [{ ...base, status: "acknowledged", canAcknowledge: false, acknowledgedAt: "2026-12-07T10:00:00Z", evidence: [{ id: "evidence-one", fileName: "bank-proof.png", mimeType: "image/png" }] }];
  const user = userEvent.setup(); renderWithQuery(<VendorPaymentChecks />);
  await user.click(await screen.findByRole("button", { name: "View details for payment BANK-001" }));
  rows = [{ ...rows[0], status: "reversed" }];
  await user.click(screen.getByRole("button", { name: "Refresh payments" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("This payment changed.");
  const dialog = within(screen.getByRole("dialog", { name: "Payment details" }));
  expect(dialog.queryByRole("button", { name: "View bank-proof.png" })).not.toBeInTheDocument();
});


it("returns to the last valid page when acknowledgement removes its final pending row", async () => {
  let total = 21;
  server.use(http.get("/api/v1/vendor/payment-checks", ({ request }) => {
    const url = new URL(request.url); queries.push(url);
    const offset = Number(url.searchParams.get("offset"));
    return HttpResponse.json({ data: { items: offset >= total ? [] : [{ ...base, projectName: offset ? "Final pending home" : "Earlier pending home" }], total, limit: 20, offset } });
  }), http.post("/api/v1/vendor/payment-checks/transaction-one/acknowledge", () => {
    total = 20;
    return HttpResponse.json({ data: { ...base, status: "acknowledged", canAcknowledge: false } });
  }));
  const user = userEvent.setup(); renderWithQuery(<VendorPaymentChecks />);
  await screen.findByText("Earlier pending home");
  await user.selectOptions(screen.getByRole("combobox", { name: "Show" }), "pending");
  await user.click(screen.getByRole("button", { name: "Next payments" }));
  await screen.findByText("Final pending home");
  await user.click(screen.getByRole("button", { name: "Check payment BANK-001" }));
  await user.click(screen.getByRole("checkbox"));
  await user.click(screen.getByRole("button", { name: "Acknowledge payment received" }));
  expect(await screen.findByText("Earlier pending home")).toBeVisible();
  expect(screen.getByText("Page 1 of 1")).toBeVisible();
  expect(queries.at(-1)?.searchParams.get("offset")).toBe("0");
  expect(screen.getByRole("button", { name: "Next payments" })).toBeDisabled();
});


it("keeps cumulative awarded totals separate from receipt summaries when filtering or searching", async () => {
  const workspace = vendorPaymentWorkspaceFixture();
  workspace.orders[0] = { ...workspace.orders[0]!, vendorId: "vendor-one", projectName: "Award project one" };
  workspace.orders.push({ ...structuredClone(workspace.orders[0]!), projectId: "project-other", projectName: "Award project two", orderId: "order-other", orderNumber: "WO-OTHER", approvedTotalPaise: 250000, paidPaise: 20000, balancePaise: 230000, issuedLines: [], scopes: [] });
  workspace.summary = { incompleteOrderCount: 0, approvedTotalPaise: 1000000, paidPaise: 30000, balancePaise: 970000 };
  let awardReads = 0;
  server.use(http.get("/api/v1/vendor/payment-requests", () => { awardReads++; return HttpResponse.json({ data: workspace }); }),
    http.get("/api/v1/vendor/payment-checks", ({ request }) => {
      const url = new URL(request.url); queries.push(url);
      return HttpResponse.json({ data: { items: url.searchParams.get("search") ? [] : [base], total: url.searchParams.get("search") ? 0 : 1, limit: 20, offset: 0, summary: { totalAmountPaise: 123456, acknowledged: 0, pending: 1 } } });
    }));
  const user = userEvent.setup(); renderWithQuery(<VendorPaymentChecks />);
  await screen.findByText("Award project one"); await screen.findByText("Oak home");
  const totals = screen.getByLabelText("Awarded payment summary");
  const receiptTotals = screen.getByLabelText("Payment summary");
  const assertSummaries = () => {
    expect(totals).toHaveTextContent("₹10,000.00"); expect(totals).toHaveTextContent("₹300.00"); expect(totals).toHaveTextContent("₹9,700.00");
    expect(receiptTotals).toHaveTextContent("₹1,234.56"); expect(totals).not.toHaveTextContent("₹1,234.56");
  };
  assertSummaries();
  await user.selectOptions(screen.getByRole("combobox", { name: "Show" }), "pending");
  await waitFor(() => expect(queries.at(-1)?.searchParams.get("status")).toBe("pending"));
  assertSummaries();
  await user.type(screen.getByRole("searchbox", { name: "Search payments" }), "unmatched");
  expect(await screen.findByText("No payments match your search.")).toBeVisible();
  assertSummaries(); expect(awardReads).toBe(1);
});

it("shows every issued Main Line in Lisno payment review without assigning fictional line amounts", async () => {
  rows[0].mainLineScope = [{ orderLineId: "line-paint", mainLineId: "main-paint", mainLineName: "Painting", itemName: "Interior walls" }, { orderLineId: "line-wood", mainLineId: "main-wood", mainLineName: "Joinery", itemName: "Wardrobes" }];
  renderWithQuery(<VendorPaymentChecks />);
  expect(await screen.findByText("Painting · Interior walls")).toBeVisible(); expect(screen.getByText("Joinery · Wardrobes")).toBeVisible();
  await userEvent.click(screen.getByRole("button", { name: "Check payment BANK-001" })); const dialog = within(screen.getByRole("dialog"));
  expect(dialog.getByText("Painting · Interior walls")).toBeVisible(); expect(dialog.getByText("Joinery · Wardrobes")).toBeVisible(); expect(dialog.getByText("₹1,234.56")).toBeVisible();
});
