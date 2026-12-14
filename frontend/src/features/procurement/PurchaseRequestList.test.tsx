import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { http, HttpResponse } from "msw";
import { beforeEach, expect, it, vi } from "vitest";
import axe from "axe-core";
import { renderWithQuery } from "../../test/render";
import { server } from "../../test/server";
import { apiClient } from "../../api/client";
import { SuperAdminMilestonePaymentRequests } from "./SuperAdminMilestonePaymentRequests";
import { directReviewFixture, scheduledRequestFixture, preparationSnapshotFixture } from "./purchaseRequestTestFixtures";
import { paymentOrderFixture, paymentPageFixture } from "./lifecycle/paymentFixtures";
import type { ProcurementMilestonePaymentRequest } from "./milestonePaymentRequestsApi";
let current: ProcurementMilestonePaymentRequest;
let listDenied = false; let detailDenied = false; let listHidden = false;
let calls: URLSearchParams[] = [];
const base = "/api/v1/admin/projects/project-a";
let client: QueryClient;
function ClientProbe() { client = useQueryClient(); return null; }
const start = () => ({ ...renderWithQuery(<MemoryRouter><ClientProbe /><SuperAdminMilestonePaymentRequests actorId="admin-a" canManage /></MemoryRouter>), client });
const open = async () => { const button = await screen.findByRole("button", { name: /Open details for Synthetic Joinery/ }); await userEvent.click(button); await screen.findByLabelText("Transaction number"); return button; };
beforeEach(() => {
  current = scheduledRequestFixture({ approvalStatus: "pending", status: "pending", canDecide: true, canSubmit: false, blockers: [], authorizedNetPaise: 7434000, payableRemainingPaise: 7434000, availableToRecordPaise: 7434000 });
  listDenied = false; detailDenied = false; listHidden = false; calls = [];
  const order = paymentOrderFixture(["record", "authorize", "reconcile"]);
  server.use(http.get("/api/v1/admin/milestone-payment-requests", ({ request }) => { const params = new URL(request.url).searchParams; calls.push(params); return listDenied ? HttpResponse.json({ error: { code: "FORBIDDEN", message: "No access" } }, { status: 403 }) : HttpResponse.json({ data: { items: listHidden || params.get("search") ? [] : [current], total: listHidden || params.get("search") ? 0 : 31, offset: Number(params.get("offset")), limit: Number(params.get("limit")), eligible: true, blockers: [], opportunities: [] } }); }),
    http.get(`${base}/milestone-payment-requests/request-a/certification`, () => HttpResponse.json({ data: { requestId: current.id, projectId: current.projectId, orderId: current.orderId, orderRevisionId: current.orderRevisionId, milestoneId: current.milestoneId, certificationId: "cert-a", version: 1, generation: 0, sourceToken: "source-a", currentSourceToken: "source-a", sourceAvailable: true, status: "certified", slots: [], canCreate: false, canReconcile: false, blockers: [], history: [] } })),
    http.get(`${base}/milestone-payment-requests/request-a`, () => detailDenied ? HttpResponse.json({ error: { code: "FORBIDDEN", message: "No access" } }, { status: 403 }) : HttpResponse.json({ data: { request: current, snapshot: preparationSnapshotFixture(), preparationDigest: "b", currentPreparationDigest: "b", submissionBlockers: [], paymentReview: directReviewFixture() } })),
    http.get(`${base}/procurement-lifecycle/payments`, () => HttpResponse.json({ data: paymentPageFixture({ ...order, procurementMilestoneRequestRequired: true }) })),
    http.get(`${base}/milestone-payment-requests`, () => HttpResponse.json({ data: { items: [current], opportunities: [], total: 1, limit: 20, offset: 0, eligible: true, blockers: [] } })),
    http.get(`${base}/procurement-lifecycle/payments/history`, () => HttpResponse.json({ data: { items: [], total: 0, limit: 20, offset: 0 } })));
});
it("renders a compact list with server search, status and page size, and resets pagination", async () => {
  start(); expect(await screen.findByRole("table", { name: "Purchase requests" })).toBeVisible();
  expect(screen.queryByRole("article", { name: /Review/ })).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Next approvals" })); await waitFor(() => expect(calls.at(-1)?.get("offset")).toBe("10"));
  await userEvent.selectOptions(screen.getByLabelText("Rows per page"), "25"); await waitFor(() => expect(calls.at(-1)?.get("limit")).toBe("25")); expect(calls.at(-1)?.get("offset")).toBe("0");
  await userEvent.type(screen.getByRole("searchbox", { name: "Search requests" }), "Another project{Enter}"); await waitFor(() => expect(calls.at(-1)?.get("search")).toBe("Another project"));
  await userEvent.selectOptions(screen.getByLabelText("Status"), "acknowledged"); await waitFor(() => expect(calls.at(-1)?.get("status")).toBe("acknowledged"));
  await userEvent.click(screen.getByRole("button", { name: "Reset" })); await waitFor(() => expect(calls.at(-1)?.has("search")).toBe(false)); expect(calls.at(-1)?.has("status")).toBe(false);
  expect((await axe.run(screen.getByRole("region", { name: "Super Admin milestone payment approvals" }), { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
});
it("opens independent detail and guards dirty close with focus return", async () => {
  start(); const opener = await open(); expect(screen.getByRole("dialog", { name: "Purchase request" })).toBeVisible();
  await userEvent.type(screen.getByLabelText("Transaction number"), "RETAINED");
  await userEvent.click(screen.getByRole("button", { name: "Close payment request" }));
  const confirm = await screen.findByRole("alertdialog", { name: "Discard unsaved changes?" });
  await userEvent.click(within(confirm).getByRole("button", { name: "Keep editing" })); expect(screen.getByLabelText("Transaction number")).toHaveValue("RETAINED");
  await userEvent.click(screen.getByRole("button", { name: "Close payment request" })); await userEvent.click(await screen.findByRole("button", { name: "Discard changes" }));
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Purchase request" })).not.toBeInTheDocument()); await waitFor(() => expect(opener).toHaveFocus());
});
it("retains a dirty payment draft when detail polling changes status and list membership", async () => {
  const { client } = start(); await open(); await userEvent.type(screen.getByLabelText("Transaction number"), "KEEP-AFTER-STATUS");
  current = { ...current, version: 2, approvalStatus: "approved", status: "approved", canDecide: false }; listHidden = true;
  await client.invalidateQueries({ queryKey: ["procurement-lifecycle", "milestone-requests"] });
  await client.invalidateQueries({queryKey:["procurement-lifecycle"]});
  expect(await screen.findByLabelText("Transaction number")).toHaveValue("KEEP-AFTER-STATUS");
  expect(screen.getByRole("button", { name: "Submit payment" })).toBeDisabled(); expect(screen.getByRole("dialog", { name: "Purchase request" })).toBeVisible();
});
it("masks cached vendor details immediately after list access is denied", async () => {
  const { client } = start(); await open(); expect(screen.getByRole("article", { name: "Review Advance payment request" })).toBeVisible();
  listDenied = true; await client.invalidateQueries({ queryKey: ["procurement-lifecycle", "milestone-requests"] });
  await screen.findByText("This purchase request is no longer available to your account."); expect(screen.queryByRole("article", { name: "Review Advance payment request" })).not.toBeInTheDocument();
});
it("has no decision selector and keeps the three payment controls", async () => {
  start(); await open();
  expect(screen.queryByLabelText("Decision")).not.toBeInTheDocument();
  expect(screen.queryByLabelText("Decision reason")).not.toBeInTheDocument();
  expect(screen.queryByLabelText("Actual payment date and time")).not.toBeInTheDocument();
  expect(screen.getByLabelText("Payment mode")).toBeVisible();
  expect(screen.getByLabelText("Transaction number")).toBeVisible();
  expect(screen.getByLabelText("Transaction proof")).toBeVisible();
});
it("blocks closing during a receipt upload", async () => {
  let finish: (value: unknown) => void = () => {};
  vi.spyOn(apiClient, "postMultipartWithProgress").mockImplementation(() => new Promise(resolve => { finish = resolve; }) as never);
  start(); await open(); await userEvent.upload(screen.getByLabelText("Transaction proof"), new File(["%PDF"], "receipt.pdf", { type: "application/pdf" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Close payment request" })).toBeDisabled());
  fireEvent.keyDown(document, { key: "Escape" }); expect(screen.getByRole("dialog", { name: "Purchase request" })).toBeVisible();
  finish({ items: [{ id: "receipt-a", name: "receipt.pdf", kind: "document" }] }); await screen.findByRole("button", { name: "receipt.pdf" });
});
it("keeps payment entries and receipt while refreshing current review details", async () => {
  vi.spyOn(apiClient, "postMultipartWithProgress").mockResolvedValue({ items: [{ id: "receipt-a", name: "receipt.pdf", kind: "document" }] } as never);
  start(); await open(); await userEvent.type(screen.getByLabelText("Transaction number"), "PAYMENT-RETAINED");
  await userEvent.upload(screen.getByLabelText("Transaction proof"), new File(["%PDF"], "receipt.pdf", { type: "application/pdf" })); await screen.findByRole("button", { name: "receipt.pdf" });
  await client.invalidateQueries({queryKey:["procurement-lifecycle"]});
  expect(screen.getByLabelText("Transaction number")).toHaveValue("PAYMENT-RETAINED"); expect(screen.getByRole("button", { name: "receipt.pdf" })).toBeVisible();
  expect(screen.queryByRole("button",{name:/Certify|Authorize milestone/})).not.toBeInTheDocument();
});
it("uses only the assigned Finance project list and detail routes",async()=>{
  const paths:string[]=[];
  server.use(http.get("/api/v1/finance/projects/project-a/milestone-payment-requests",({request})=>{paths.push(new URL(request.url).pathname);return HttpResponse.json({data:{items:[current],total:1,limit:10,offset:0,eligible:true,blockers:[],opportunities:[]}});}),http.get("/api/v1/finance/projects/project-a/milestone-payment-requests/request-a",({request})=>{paths.push(new URL(request.url).pathname);return HttpResponse.json({data:{request:current,snapshot:preparationSnapshotFixture(),preparationDigest:"b",currentPreparationDigest:"b",paymentReview:directReviewFixture()}});}));
  renderWithQuery(<MemoryRouter><SuperAdminMilestonePaymentRequests actorId="finance-a" audience="finance" projectId="project-a" canManage/></MemoryRouter>);
  await open();expect(paths).toHaveLength(2);expect(paths.every(path=>path.startsWith("/api/v1/finance/projects/project-a/"))).toBe(true);
});
it("does not disclose mismatched project rows to Finance",async()=>{
  server.use(http.get("/api/v1/finance/projects/project-a/milestone-payment-requests",()=>HttpResponse.json({data:{items:[{...current,projectId:"project-b",vendorName:"Other project vendor"}],total:1,limit:10,offset:0,eligible:true,blockers:[],opportunities:[]}})));
  renderWithQuery(<MemoryRouter><SuperAdminMilestonePaymentRequests actorId="finance-a" audience="finance" projectId="project-a" canManage/></MemoryRouter>);
  expect(await screen.findByText("Purchase requests do not match the selected project.")).toBeVisible();expect(screen.queryByText("Other project vendor")).not.toBeInTheDocument();
});
it("keeps the approved request record-only form open while entering payment details",async()=>{
  current={...current,approvalStatus:"approved",status:"approved",canDecide:false,canRecord:true};
  server.use(http.get(`${base}/milestone-payment-requests/request-a`,()=>HttpResponse.json({data:{request:current,snapshot:preparationSnapshotFixture(),preparationDigest:"b",currentPreparationDigest:"b",paymentReview:directReviewFixture({actions:{approve:false,approveAndRecord:false,record:true}})}})));
  start();await open();await userEvent.type(screen.getByLabelText("Transaction number"),"APPROVED-PAYMENT");
  expect(screen.getByLabelText("Transaction number")).toHaveValue("APPROVED-PAYMENT");expect(screen.getByRole("button",{name:"Submit payment"})).toBeVisible();
  expect(screen.queryByLabelText("Decision")).not.toBeInTheDocument();
});
