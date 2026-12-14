import { vendorLoginAccessFixture } from "./vendorLoginAccessFixtures";
import type { VendorLoginAccess } from "./vendorLoginAccessApi";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PermissionCode, Role } from "../../api/authorization-contract";
import { authorizationFor } from "../../test/authFixtures";
import { renderWithQuery } from "../../test/render";
import { server } from "../../test/server";
import type { VendorKpiAssessment, VendorKpiPublicInspection, VendorKpiStaffDetail } from "../../../../shared/knowledge/vendorKpi";
import type { VendorInductionStaffDetail } from "../../../../shared/knowledge/vendorInduction";
import { VendorKpiStaffPage } from "./VendorKpiStaffPage";
import { VendorKpiPublicPage } from "./VendorKpiPublicPage";
import { vendorKpiKeys } from "./vendorKpiApi";
import { projectProcurementKeys } from "./projectProcurementApi";
import { captureVendorKpiTokenBeforeRouterMount } from "./vendorKpiTokenVault";
import { useState, type ComponentProps } from "react";
import { ProcurementVendorDraftProvider, useProcurementVendorDraft, type RetainedVendorDraft } from "./ProcurementVendorDraftProvider";
import { completeVendor } from "./vendorProfile.fixtures";
import { vendorDraft } from "./vendorProfileDraft";
import { proposalFixture } from "../vendor-basket-proposals/proposal.fixtures";
import type { ProcurementVendorEditor } from "./ProcurementVendorEditor";

let editorHarness = false;
let editorProps: ComponentProps<typeof ProcurementVendorEditor> | null = null;
let retainedAtDestination: RetainedVendorDraft | null = null;
let editorSnapshot: RetainedVendorDraft;
vi.mock("./ProcurementVendorEditor", async importOriginal => {
  const actual = await importOriginal<typeof import("./ProcurementVendorEditor")>();
  return { ...actual, ProcurementVendorEditor: (props: ComponentProps<typeof ProcurementVendorEditor>) => editorHarness ? <EditorCallbackHarness {...props} /> : <actual.ProcurementVendorEditor {...props} /> };
});
function EditorCallbackHarness(props: ComponentProps<typeof ProcurementVendorEditor>) {
  editorProps = props;
  const retained = useProcurementVendorDraft();
  const [name, setName] = useState(props.retainedDraft?.draft.name ?? "Unsaved profile");
  function preserve() { retained.retain({ ...editorSnapshot, draft: { ...editorSnapshot.draft, name } }); }
  return <section role="dialog" aria-label="Vendor editor callback fixture"><label>Draft entity name<input value={name} onChange={event => setName(event.target.value)} /></label>
    <button onClick={() => { preserve(); props.onRequestSubmitted?.(proposalFixture({ status: "pending", vendorName: null })); }}>Confirm basket request submitted</button>
    <button onClick={() => { preserve(); props.onOpenRequests?.(); }}>Open all my requests</button><button onClick={props.onClose}>Discard vendor draft</button></section>;
}
function RequestsDestination() {
  retainedAtDestination = useProcurementVendorDraft().retained;
  return <section><h1>Requests destination</h1><p>{retainedAtDestination?.draft.name}</p><Link to="/procurement/vendors/vendor-one">Return to vendor</Link><Link to="/procurement/vendors/vendor-two">Open another vendor</Link></section>;
}
function staffWithDrafts() {
  editorHarness = true;
  const file = new File(["Synthetic image"], "retained-site.png", { type: "image/png" });
  editorSnapshot = { base: { ...completeVendor, version: 4 }, draft: vendorDraft(completeVendor), photo: file, removePhoto: false, confirmAddress: true, certificate: { file: null, uploadError: "", command: null } };
  server.use(http.get("/api/v1/admin/ai-estimator-knowledge/vendors/vendor-one", () => data({ ...completeVendor, version: 5 })));
  return renderWithQuery(<ProcurementVendorDraftProvider><MemoryRouter initialEntries={["/procurement/vendors/vendor-one"]}><Routes><Route path="/procurement/vendors/:vendorId" element={<VendorKpiStaffPage />} /><Route path="/procurement/requests" element={<RequestsDestination />} /></Routes></MemoryRouter></ProcurementVendorDraftProvider>);
}

const token = "abcdefghijklmnopqrstuvwxyzABCDEFGH123456789";
const data = (value: unknown) => HttpResponse.json({ data: value });
const denied = () => HttpResponse.json({ error: { code: "FORBIDDEN", message: "Access revoked" } }, { status: 403 });
let role: Role = "procurement";
let permissions: readonly PermissionCode[] | undefined;
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => ({ user: { id: role === "procurement" ? "staff-a" : "staff-b", name: "Staff", role }, authorization: authorizationFor(role, permissions) }) }));

const base: VendorKpiStaffDetail = {
  vendor: { id: "vendor-one", code: "TIMBER", name: "Timber House", status: "active", vendorType: "execution", workProfile: "Cabinetry", mainBasketNames: ["Carpentry"], subBasketNames: ["Cabinets"], emailAvailable: true },
  rubricVersion: 1, selfAssessment: null, procurementAssessment: null, officialScoreBps: null,
  request: null, requestEligibility: "ready",
  onboarding: { request: null, requestEligibility: "ready", kpiStatus: "required", inductionStatus: "required", expectedInductionRequestVersion: null, expectedOnboardingRequestVersion: null }
};
const assessment: VendorKpiAssessment = {
  id: "assessment-one", vendorId: "vendor-one", source: "procurement", vendorType: "execution", rubricVersion: 1,
  scores: [{ key: "timeline", score: 90 }, { key: "quality", score: 95 }, { key: "budget", score: 85 }, { key: "site_discipline", score: 90 }],
  averageScoreBps: 9000, revision: 1, comment: null, submittedAt: "2026-09-28T00:00:00.000Z"
};
const publicVendor: VendorKpiPublicInspection["vendor"] = {
  name: "Sample Supplier", vendorType: "supplier", workProfile: "Supply",
  representativeName: "Asha Demo", representativePosition: "Owner"
};
const inductionBase: VendorInductionStaffDetail = {
  vendor: { id: "vendor-one", name: "Timber House", vendorType: "execution", emailAvailable: true },
  activation: { lifecycleStatus: "active", effectiveStatus: "under_review", gates: { inductionApproved: false, vendorSelfKpiComplete: false, procurementKpiComplete: false, profileComplete: true, physicalAddressVerified: true } },
  draft: null, published: null, request: null, requestEligibility: "no_published_questionnaire", submission: null, review: null, history: { submissions: [], reviews: [] }
};

function staff() {
  let client!: QueryClient;
  function Capture() { client = useQueryClient(); return <VendorKpiStaffPage />; }
  const path = role === "super_admin" ? "/admin/procurement/vendors/vendor-one" : "/procurement/vendors/vendor-one";
  const view = renderWithQuery(<MemoryRouter initialEntries={[path]}><Routes><Route path="/admin/procurement/vendors/:vendorId" element={<Capture />} /><Route path="/procurement/vendors/:vendorId" element={<Capture />} /></Routes></MemoryRouter>);
  return { ...view, get client() { return client; } };
}
function publicPage() {
  window.history.replaceState(null, "", `/vendor-kpi#token=${token}`);
  captureVendorKpiTokenBeforeRouterMount();
  return renderWithQuery(<VendorKpiPublicPage />);
}

beforeEach(() => {
  server.use(http.get("/api/v1/procurement/vendors/vendor-one/login-access", () => HttpResponse.json({ data: vendorLoginAccessFixture })));
  role = "procurement"; permissions = undefined; editorHarness = false; editorProps = null; retainedAtDestination = null;
  window.history.replaceState(null, "", "/");
  captureVendorKpiTokenBeforeRouterMount();
  server.use(http.get("/api/v1/procurement/vendor-kpis/vendor-one", () => data(base)));
  server.use(http.get("/api/v1/procurement/vendor-inductions/vendor-one", () => data(inductionBase)));
});

describe("staff vendor KPI", () => {
  it.each(["procurement", "super_admin"] as const)("lets %s refresh a cleared email conflict and explicitly send the vendor invitation", async actor => {
    role = actor;
    const commands: unknown[] = [];
    let loginAccess: VendorLoginAccess = {
      ...vendorLoginAccessFixture, access: "blocked", blockedReasonCode: "VENDOR_EMAIL_CONFLICT", availableActions: []
    };
    server.use(
      http.get("/api/v1/procurement/vendors/vendor-one/login-access", () => data(loginAccess)),
      http.post("/api/v1/procurement/vendors/vendor-one/login-access/send", async ({ request }) => {
        commands.push(await request.json());
        loginAccess = { ...loginAccess, delivery: { ...loginAccess.delivery, state: "queued" }, availableActions: [] };
        return data(loginAccess);
      })
    );
    staff();
    const panel = await screen.findByRole("region", { name: "Vendor login access" });
    expect(await within(panel).findByText("Access blocked")).toBeVisible();
    expect(within(panel).getByText(/The saved email belongs to another account/)).toBeVisible();
    expect(within(panel).queryByRole("button", { name: "Send invitation" })).not.toBeInTheDocument();
    loginAccess = { ...vendorLoginAccessFixture, vendorVersion: 7 };
    await userEvent.click(within(panel).getByRole("button", { name: "Refresh access" }));
    const send = await within(panel).findByRole("button", { name: "Send invitation" });
    expect(send).toBeEnabled();
    expect(within(panel).queryByText(/The saved email belongs to another account/)).not.toBeInTheDocument();
    expect(commands).toEqual([]);
    await userEvent.click(send);
    expect(await within(panel).findByText("Email queued. Delivery status will update after processing.")).toBeVisible();
    expect(commands).toEqual([{ expectedVendorVersion: 7, invitationId: null, expectedInvitationVersion: null, idempotencyKey: expect.any(String) }]);
    expect(within(panel).queryByText("Account active")).not.toBeInTheDocument();
  });

  it("offers a login invitation in the saved vendor overview before any order", async () => {
    const commands: unknown[] = [];
    let loginAccess = vendorLoginAccessFixture;
    server.use(
      http.get("/api/v1/procurement/vendors/vendor-one/login-access", () => data(loginAccess)),
      http.post("/api/v1/procurement/vendors/vendor-one/login-access/send", async ({ request }) => {
        commands.push(await request.json());
        loginAccess = { ...loginAccess, delivery: { ...loginAccess.delivery, state: "queued" }, availableActions: [] };
        return data(loginAccess);
      })
    );
    staff();
    const panel = await screen.findByRole("region", { name: "Vendor login access" });
    await userEvent.click(await within(panel).findByRole("button", { name: "Send invitation" }));
    expect(await within(panel).findByText("Email queued. Delivery status will update after processing.")).toBeVisible();
    expect(commands).toEqual([{ expectedVendorVersion: 4, invitationId: null, expectedInvitationVersion: null, idempotencyKey: expect.any(String) }]);
    expect(screen.getByRole("button", { name: "Save Procurement KPI" })).toBeVisible();
  });

  it.each(["procurement", "super_admin"] as const)("shows role-specific vendor detail and saves an official score for %s", async (actor) => {
    role = actor;
    const writes: unknown[] = [];
    server.use(http.put("/api/v1/procurement/vendor-kpis/vendor-one/procurement", async ({ request }) => {
      writes.push(await request.json());
      return data({ ...base, procurementAssessment: assessment, officialScoreBps: 9000 });
    }));
    const view = staff(); const user = userEvent.setup();
    view.client.setQueryData(projectProcurementKeys.vendorSearch(""), { pages: [], pageParams: [] });
    expect(await screen.findByRole("heading", { name: "Timber House" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Back to vendors" })).toHaveAttribute("href", actor === "super_admin" ? "/admin/procurement/vendors" : "/procurement/vendors");
    expect(screen.getByText("Not rated")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Save Procurement KPI" }));
    expect(screen.getByRole("spinbutton", { name: /Timeline/ })).toHaveFocus();
    expect(screen.getAllByText("Enter a rating from 0 to 100.")).toHaveLength(4);
    for (const [label, score] of [["Timeline", "90"], ["Quality", "95"], ["Budget", "85"], ["Site discipline (reports and people on time)", "90"]] as const) await user.type(screen.getByRole("spinbutton", { name: label }), score);
    await user.click(screen.getByRole("button", { name: "Save Procurement KPI" }));
    expect(await screen.findByText("Procurement KPI saved.")).toBeVisible();
    expect(view.client.getQueryState(projectProcurementKeys.vendorSearch(""))?.isInvalidated).toBe(true);
    expect(screen.getByText("90/100")).toBeVisible();
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({ expectedRevision: null, rubricVersion: 1, scores: assessment.scores });
  });

  it("keeps vendor self score separate and sends a request only with permission", async () => {
    const requests: unknown[] = [];
    server.use(http.post("/api/v1/procurement/vendor-kpis/vendor-one/requests", async ({ request }) => {
      requests.push(await request.json());
      return data({ ...base, request: { status: "sent", version: 1, requestedAt: "2026-09-28T00:00:00Z", expiresAt: "2026-09-29T00:00:00Z", sentAt: "2026-09-28T00:00:00Z", canResendAt: null }, requestEligibility: "pending", onboarding: { ...base.onboarding!, request: { status: "sent", version: 1, requestedAt: "2026-09-28T00:00:00Z", expiresAt: "2026-09-29T00:00:00Z", sentAt: "2026-09-28T00:00:00Z", canResendAt: null }, requestEligibility: "pending", expectedInductionRequestVersion: 1, expectedOnboardingRequestVersion: 1 } });
    }));
    staff(); const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Request KPI and induction" }));
    expect(await screen.findByText(/Onboarding email: sent/)).toBeVisible();
    expect(requests).toEqual([{ expectedRequestVersion: null, expectedInductionRequestVersion: null, expectedOnboardingRequestVersion: null, idempotencyKey: expect.any(String) }]);
    expect(screen.getByText("Not rated")).toBeVisible();
  });

  it("reports a saved failed-delivery state without claiming an email was sent", async () => {
    server.use(http.post("/api/v1/procurement/vendor-kpis/vendor-one/requests", () => data({
      ...base,
      request: { status: "failed", version: 1, requestedAt: "2026-09-28T00:00:00Z", expiresAt: "2026-09-29T00:00:00Z", sentAt: null, canResendAt: null },
      requestEligibility: "ready",
      onboarding: { ...base.onboarding!, request: { status: "failed", version: 1, requestedAt: "2026-09-28T00:00:00Z", expiresAt: "2026-09-29T00:00:00Z", sentAt: null, canResendAt: null }, expectedInductionRequestVersion: 1, expectedOnboardingRequestVersion: 1 }
    })));
    staff(); const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Request KPI and induction" }));
    expect(await screen.findByText("Email delivery failed. You can retry the KPI and induction request.")).toBeVisible();
    expect(screen.getByText(/Onboarding email: failed/)).toBeVisible();
    expect(screen.queryByText("KPI and induction email sent with the outstanding vendor forms.")).not.toBeInTheDocument();
  });

  it("refreshes an external self submission without turning it into the official score", async () => {
    const self: VendorKpiAssessment = { ...assessment, id: "self-one", source: "vendor_self", averageScoreBps: 9000 };
    let current: VendorKpiStaffDetail = base;
    server.use(http.get("/api/v1/procurement/vendor-kpis/vendor-one", () => data(current)));
    staff(); const user = userEvent.setup();
    expect(await screen.findByRole("button", { name: "Request KPI and induction" })).toBeVisible();
    current = { ...base, selfAssessment: self, requestEligibility: "self_submitted", onboarding: { ...base.onboarding!, kpiStatus: "submitted", inductionStatus: "awaiting_review", requestEligibility: "awaiting_procurement" } };
    await user.click(screen.getByRole("button", { name: "Refresh KPI" }));
    const selfPanel = await screen.findByRole("region", { name: "Vendor self rating" });
    expect(within(selfPanel).getByText("90/100")).toBeVisible();
    expect(screen.getByText("Not rated")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Request KPI and induction" })).not.toBeInTheDocument();
  });

  it("requests outstanding induction after KPI submission and preserves the score", async () => {
    const self = { ...assessment, source: "vendor_self" as const };
    const current = { ...base, selfAssessment: self, requestEligibility: "self_submitted" as const,
      onboarding: { ...base.onboarding!, kpiStatus: "submitted" as const, expectedInductionRequestVersion: 2, expectedOnboardingRequestVersion: 3 } };
    const writes: unknown[] = [];
    server.use(http.get("/api/v1/procurement/vendor-kpis/vendor-one", () => data(current)),
      http.post("/api/v1/procurement/vendor-kpis/vendor-one/requests", async ({ request }) => { writes.push(await request.json()); return data(current); }));
    staff();
    const requestButton = await screen.findByRole("button", { name: "Request KPI and induction" });
    requestButton.focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]).toMatchObject({ expectedInductionRequestVersion: 2, expectedOnboardingRequestVersion: 3 });
    expect(screen.getByText(/Vendor KPI: Submitted. Induction: Awaiting vendor/)).toBeVisible();
    expect(within(screen.getByRole("region", { name: "Vendor self rating" })).getByText("90/100")).toBeVisible();
  });

  it("requires induction request permission and does not infer missing onboarding state", async () => {
    permissions = ["procurement.vendor_kpi.read", "procurement.vendor_kpi.request", "procurement.vendor_induction.read"];
    const view = staff();
    await screen.findByRole("heading", { name: "Timber House" });
    expect(screen.queryByRole("button", { name: "Request KPI and induction" })).not.toBeInTheDocument();
    view.unmount(); permissions = undefined;
    server.use(http.get("/api/v1/procurement/vendor-kpis/vendor-one", () => data({ ...base, onboarding: undefined })));
    staff();
    expect(await screen.findByText("Onboarding status is unavailable. Refresh before requesting KPI and induction.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Request KPI and induction" })).not.toBeInTheDocument();
  });

  it("shows incomplete induction as an activation requirement after both KPI ratings", async () => {
    server.use(http.get("/api/v1/procurement/vendor-kpis/vendor-one", () => data({ ...base, selfAssessment: { ...assessment, source: "vendor_self" }, procurementAssessment: assessment, officialScoreBps: 9000,
      onboarding: { ...base.onboarding!, kpiStatus: "submitted", inductionStatus: "awaiting_review", requestEligibility: "awaiting_procurement" } })),
      http.get("/api/v1/procurement/vendor-inductions/vendor-one", () => data({ ...inductionBase, activation: { ...inductionBase.activation, gates: { ...inductionBase.activation.gates, vendorSelfKpiComplete: true, procurementKpiComplete: true } } })));
    staff();
    expect(await screen.findByText("Vendor submissions are complete. Procurement must finish its KPI rating and induction review before activation.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Request KPI and induction" })).not.toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Vendor activation" })).getByText("Under Review")).toBeVisible();
    expect(screen.getByRole("button", { name: "Open induction" })).toBeVisible();
  });

  it("refreshes a stale combined request version instead of silently retrying", async () => {
    let reads = 0;
    server.use(http.get("/api/v1/procurement/vendor-kpis/vendor-one", () => { reads++; return data(base); }),
      http.post("/api/v1/procurement/vendor-kpis/vendor-one/requests", () => HttpResponse.json({ error: { code: "VERSION_CONFLICT", message: "Changed" } }, { status: 409 })));
    staff();
    await userEvent.click(await screen.findByRole("button", { name: "Request KPI and induction" }));
    expect(await screen.findByText("The request state changed. Review the latest status and try again.")).toBeVisible();
    await waitFor(() => expect(reads).toBeGreaterThan(1));
  });

  it("uses a new staff idempotency key when scores change after an uncertain response", async () => {
    const writes: Array<{ idempotencyKey: string; scores: Array<{ key: string; score: number }> }> = [];
    server.use(http.put("/api/v1/procurement/vendor-kpis/vendor-one/procurement", async ({ request }) => {
      writes.push(await request.json() as typeof writes[number]);
      return writes.length === 1 ? HttpResponse.json({ error: { code: "TEMPORARY", message: "Try again" } }, { status: 503 }) : data({ ...base, procurementAssessment: assessment, officialScoreBps: 9000 });
    }));
    staff(); const user = userEvent.setup();
    await screen.findByRole("heading", { name: "Timber House" });
    for (const label of ["Timeline", "Quality", "Budget", "Site discipline (reports and people on time)"]) await user.type(screen.getByRole("spinbutton", { name: label }), "85");
    await user.click(screen.getByRole("button", { name: "Save Procurement KPI" }));
    expect(await screen.findByText("Try again")).toBeVisible();
    const timeline = screen.getByRole("spinbutton", { name: "Timeline" });
    await user.clear(timeline); await user.type(timeline, "90");
    await user.click(screen.getByRole("button", { name: "Save Procurement KPI" }));
    expect(await screen.findByText("Procurement KPI saved.")).toBeVisible();
    expect(writes).toHaveLength(2);
    expect(writes[0].scores.find(({ key }) => key === "timeline")?.score).toBe(85);
    expect(writes[1].scores.find(({ key }) => key === "timeline")?.score).toBe(90);
    expect(writes[1].idempotencyKey).not.toBe(writes[0].idempotencyKey);
  });

  it("fails closed on direct permission loss and a denied refetch", async () => {
    permissions = ["procurement.vendor_directory.read"];
    const fetch = vi.spyOn(globalThis, "fetch");
    const deniedView = staff();
    expect(screen.getByText("You do not have permission to view this vendor KPI.")).toBeVisible();
    expect(fetch).not.toHaveBeenCalled();
    fetch.mockRestore();
    deniedView.unmount();
    permissions = undefined;
    const view = staff();
    expect(await screen.findByRole("heading", { name: "Timber House" })).toBeVisible();
    server.use(http.get("/api/v1/procurement/vendor-kpis/vendor-one", denied));
    await act(async () => { await view.client.invalidateQueries({ queryKey: vendorKpiKeys.detail("staff-a", "vendor-one") }); });
    expect(await screen.findByText("You do not have permission to view this vendor KPI.")).toBeVisible();
    expect(screen.queryByText("Cabinetry")).not.toBeInTheDocument();
  });
});

describe("one-time public vendor form", () => {
  it("scrubs token before rendering, validates supplier categories, and submits self score", async () => {
    const inspected: unknown[] = []; const submitted: unknown[] = [];
    server.use(
      http.post("/api/v1/vendor-kpi/inspect", async ({ request }) => { inspected.push(await request.json()); return data({ vendor: { ...publicVendor, code: "SUP-1", mainBasketNames: ["Fixtures"], subBasketNames: ["Hardware"] }, rubricVersion: 1, expiresAt: "2099-01-01T00:00:00Z" }); }),
      http.post("/api/v1/vendor-kpi/submit", async ({ request }) => { submitted.push(await request.json()); return data({ averageScoreBps: 8600, submittedAt: "2026-09-28T00:00:00Z" }); })
    );
    publicPage(); const user = userEvent.setup();
    expect(window.location.href).not.toContain(token);
    expect(await screen.findByRole("heading", { name: "Vendor self assessment" })).toBeVisible();
    expect(await screen.findByText("Sample Supplier")).toBeVisible();
    const details = screen.getByRole("region", { name: "Vendor details" });
    expect(within(details).getByText("Vendor name")).toBeVisible();
    expect(within(details).getByText("Vendor type")).toBeVisible();
    expect(within(details).getByText("Supplier")).toBeVisible();
    expect(within(details).getByText("Work profile")).toBeVisible();
    expect(within(details).getByText("Supply")).toBeVisible();
    expect(within(details).getByText("Representative")).toBeVisible();
    expect(within(details).getByText("Asha Demo")).toBeVisible();
    expect(within(details).getByText("Position")).toBeVisible();
    expect(within(details).getByText("Owner")).toBeVisible();
    expect(within(details).queryByText("SUP-1")).not.toBeInTheDocument();
    expect(within(details).queryByText(/basket/i)).not.toBeInTheDocument();
    expect(within(details).queryByText("Fixtures")).not.toBeInTheDocument();
    expect(screen.queryByText("Procurement rating")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save Vendor KPI" }));
    expect(screen.getByRole("spinbutton", { name: /Rates offered/ })).toHaveFocus();
    const form = screen.getByRole("form", { name: "Your self rating" });
    for (const label of ["Rates offered", "Service communication", "Delivery coordination", "Defect liability addressal", "Commitment to timelines"]) await user.type(within(form).getByRole("spinbutton", { name: label }), "86");
    await user.click(screen.getByRole("button", { name: "Save Vendor KPI" }));
    expect(await screen.findByRole("heading", { name: "Assessment saved" })).toBeVisible();
    expect(inspected).toEqual([{ token }]);
    expect(submitted).toHaveLength(1);
    expect(submitted[0]).toMatchObject({ token, rubricVersion: 1, scores: expect.arrayContaining([{ key: "rates_offered", score: 86 }]) });
    expect(window.location.href).not.toContain(token);
  });

  it("shows a neutral unavailable state without disclosing vendor details", async () => {
    server.use(http.post("/api/v1/vendor-kpi/inspect", denied));
    publicPage();
    expect(await screen.findByText(/assessment link is unavailable/)).toBeVisible();
    expect(screen.queryByText("Timber House")).not.toBeInTheDocument();
    expect(window.location.href).not.toContain(token);
  });

  it("labels missing representative details without adding internal vendor fields", async () => {
    server.use(http.post("/api/v1/vendor-kpi/inspect", () => data({
      vendor: { ...publicVendor, vendorType: "execution", representativeName: "", representativePosition: "" },
      rubricVersion: 1, expiresAt: "2099-01-01T00:00:00Z"
    })));
    publicPage();
    const details = await screen.findByRole("region", { name: "Vendor details" });
    expect(within(details).getByText("Execution vendor")).toBeVisible();
    expect(within(details).getAllByText("Not recorded")).toHaveLength(2);
    expect(within(details).queryByText(/basket|SUP-1/i)).not.toBeInTheDocument();
  });

  it("generates a submission key when crypto.randomUUID is unavailable", async () => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis.crypto, "randomUUID");
    Object.defineProperty(globalThis.crypto, "randomUUID", { configurable: true, value: undefined });
    try {
      let submitted: Record<string, unknown> | null = null;
      server.use(
        http.post("/api/v1/vendor-kpi/inspect", () => data({ vendor: publicVendor, rubricVersion: 1, expiresAt: "2099-01-01T00:00:00Z" })),
        http.post("/api/v1/vendor-kpi/submit", async ({ request }) => { submitted = await request.json() as Record<string, unknown>; return data({ averageScoreBps: 8600, submittedAt: "2026-09-28T00:00:00Z" }); })
      );
      publicPage(); const user = userEvent.setup();
      await screen.findByText("Sample Supplier");
      for (const label of ["Rates offered", "Service communication", "Delivery coordination", "Defect liability addressal", "Commitment to timelines"]) await user.type(screen.getByRole("spinbutton", { name: label }), "86");
      await user.click(screen.getByRole("button", { name: "Save Vendor KPI" }));
      expect(await screen.findByRole("heading", { name: "Assessment saved" })).toBeVisible();
      expect(submitted).not.toBeNull();
      expect((submitted as Record<string, unknown> | null)?.idempotencyKey).toEqual(expect.stringMatching(/^procurement-\d+-/));
    } finally {
      if (descriptor) Object.defineProperty(globalThis.crypto, "randomUUID", descriptor);
      else delete (globalThis.crypto as { randomUUID?: () => string }).randomUUID;
    }
  });

  it("sends edited self scores with a fresh key after an uncertain response", async () => {
    const writes: Array<{ idempotencyKey: string; scores: Array<{ key: string; score: number }> }> = [];
    server.use(
      http.post("/api/v1/vendor-kpi/inspect", () => data({ vendor: publicVendor, rubricVersion: 1, expiresAt: "2099-01-01T00:00:00Z" })),
      http.post("/api/v1/vendor-kpi/submit", async ({ request }) => {
        writes.push(await request.json() as typeof writes[number]);
        return writes.length === 1 ? HttpResponse.json({ error: { code: "TEMPORARY", message: "Try again" } }, { status: 503 }) : data({ averageScoreBps: 8620, submittedAt: "2026-09-28T00:00:00Z" });
      })
    );
    publicPage(); const user = userEvent.setup();
    await screen.findByText("Sample Supplier");
    for (const label of ["Rates offered", "Service communication", "Delivery coordination", "Defect liability addressal", "Commitment to timelines"]) await user.type(screen.getByRole("spinbutton", { name: label }), "86");
    await user.click(screen.getByRole("button", { name: "Save Vendor KPI" }));
    expect(await screen.findByText(/response could not be confirmed/)).toBeVisible();
    const rates = screen.getByRole("spinbutton", { name: "Rates offered" });
    await user.clear(rates); await user.type(rates, "87");
    await user.click(screen.getByRole("button", { name: "Save Vendor KPI" }));
    expect(await screen.findByRole("heading", { name: "Assessment saved" })).toBeVisible();
    expect(writes).toHaveLength(2);
    expect(writes[0].scores.find(({ key }) => key === "rates_offered")?.score).toBe(86);
    expect(writes[1].scores.find(({ key }) => key === "rates_offered")?.score).toBe(87);
    expect(writes[1].idempotencyKey).not.toBe(writes[0].idempotencyKey);
  });
});


describe("staff vendor basket request completion", () => {
  it("closes the vendor editor after a basket request and resumes the retained original draft", async () => {
    const user = userEvent.setup(); staffWithDrafts();
    await user.click(await screen.findByRole("button", { name: "Edit vendor" }));
    await screen.findByRole("dialog", { name: "Vendor editor callback fixture" });
    await user.clear(screen.getByRole("textbox", { name: "Draft entity name" }));
    await user.type(screen.getByRole("textbox", { name: "Draft entity name" }), "Preserved local vendor name");
    await user.click(screen.getByRole("button", { name: "Confirm basket request submitted" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("Request submitted to Super Admin. Your vendor draft is available to resume.")).toBeVisible();
    expect(screen.getByRole("link", { name: "View all my requests" })).toHaveAttribute("href", "/procurement/requests");
    const resume = screen.getByRole("button", { name: "Resume vendor draft" }); await waitFor(() => expect(resume).toHaveFocus());
    await user.click(resume); await screen.findByRole("dialog", { name: "Vendor editor callback fixture" });
    expect(screen.getByRole("textbox", { name: "Draft entity name" })).toHaveValue("Preserved local vendor name");
    expect(editorProps?.retainedDraft?.base).toBe(editorSnapshot.base);
    expect(editorProps?.retainedDraft?.base?.version).toBe(4);
    expect(editorProps?.retainedDraft?.photo).toBe(editorSnapshot.photo);
    expect(editorProps?.existing?.version).toBe(5);
  });

  it("retains the vendor draft across requests navigation and returns it to the same vendor", async () => {
    const user = userEvent.setup(); staffWithDrafts();
    await user.click(await screen.findByRole("button", { name: "Edit vendor" }));
    await screen.findByRole("dialog", { name: "Vendor editor callback fixture" });
    await user.click(screen.getByRole("button", { name: "Open all my requests" }));
    expect(await screen.findByRole("heading", { name: "Requests destination" })).toBeVisible();
    expect(retainedAtDestination?.photo).toBe(editorSnapshot.photo);
    expect(retainedAtDestination?.base).toBe(editorSnapshot.base);
    await user.click(screen.getByRole("link", { name: "Return to vendor" }));
    await user.click(await screen.findByRole("button", { name: "Resume vendor draft" }));
    await screen.findByRole("dialog", { name: "Vendor editor callback fixture" });
    expect(editorProps?.retainedDraft).toBe(retainedAtDestination);
    await user.click(screen.getByRole("button", { name: "Discard vendor draft" }));
    expect(screen.queryByRole("button", { name: "Resume vendor draft" })).not.toBeInTheDocument();
  });

  it("does not replace a retained vendor draft while opening a different vendor", async () => {
    const user = userEvent.setup(); staffWithDrafts();
    server.use(
      http.get("/api/v1/procurement/vendor-kpis/vendor-two", () => data({ ...base, vendor: { ...base.vendor, id: "vendor-two", name: "Other vendor" } })),
      http.get("/api/v1/procurement/vendor-inductions/vendor-two", () => data({ ...inductionBase, vendor: { ...inductionBase.vendor, id: "vendor-two", name: "Other vendor" } })),
      http.get("/api/v1/procurement/vendors/vendor-two/login-access", () => data({ ...vendorLoginAccessFixture, vendorId: "vendor-two" }))
    );
    await user.click(await screen.findByRole("button", { name: "Edit vendor" })); await screen.findByRole("dialog", { name: "Vendor editor callback fixture" });
    await user.click(screen.getByRole("button", { name: "Open all my requests" })); await user.click(await screen.findByRole("link", { name: "Open another vendor" }));
    await screen.findByRole("heading", { name: "Other vendor" }); await user.click(screen.getByRole("button", { name: "Edit vendor" }));
    expect(screen.getByText("Resume your saved vendor draft from Vendors and save or discard it before editing another vendor.")).toBeVisible();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it.each([true, false])("uses the proposal creation permission for editor basket requests (allowed=%s)", async allowed => {
    permissions = ["procurement.vendor_kpi.read", "procurement.vendor_directory.read", "procurement.vendor_directory.update", ...(allowed ? ["procurement.vendor_basket_proposal.create" as const] : ["procurement.vendor_classification.create" as const])];
    const user = userEvent.setup(); staffWithDrafts();
    await user.click(await screen.findByRole("button", { name: "Edit vendor" })); await screen.findByRole("dialog", { name: "Vendor editor callback fixture" });
    expect(editorProps?.canRequestMainBasket).toBe(allowed);
  });
});
