import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { useConfiguredRuntime } from "../../runtime/RuntimeProvider";
import { CustomCostingInbox } from "./CustomCostingInbox";
import { CustomCostingPanel } from "./CustomCostingPanel";
import { StaffEstimateLifecycle } from "../estimate-authoring/StaffEstimateLifecycle";
import { actor, estimateFixture, lineFixture } from "../estimate-authoring/__tests__/fixtures";
import { costingLine, costingRequest, costingSuggestions, costingWorkspace } from "./__tests__/fixtures";
import type { CustomCostingWorkspace } from "../../../../shared/estimation/estimateCustomCosting";
import { ApiError } from "../../core/http/apiClient";

jest.mock("../../runtime/RuntimeProvider", () => ({ useConfiguredRuntime: jest.fn() }));
jest.mock("../documents/ProtectedDocumentViewer", () => ({ ProtectedDocumentViewer: () => null }));
const runtimeMock = jest.mocked(useConfiguredRuntime);
function setup(initial = costingWorkspace(), pending = false) {
  let workspace = initial; let accepted = !pending;
  const get = jest.fn(async (path: string) => {
    if (path.includes("/designer-suggestions?")) return costingSuggestions;
    if (path.startsWith("/designer/custom-costing-requests?")) return { items: [{ ...costingRequest, status: accepted ? "accepted" : "pending", canDecide: !accepted, canOpenWorkspace: accepted }], pagination: { limit: 20, offset: 0, total: 1, hasMore: false } };
    if (path === "/estimates/estimate-a/custom-costing") return workspace;
    throw new Error(`Unexpected GET ${path}`);
  });
  const post = jest.fn(async (path: string, body: Record<string, unknown>) => {
    if (path === "/designer/custom-costing-requests/request-a/decision") { accepted = body.decision === "accept"; return { ...costingRequest, version: 2, status: accepted ? "accepted" : "declined", canDecide: false, canOpenWorkspace: accepted }; }
    if (path === "/estimates/estimate-a/custom-costing/requests") return { ...costingRequest, canCancel: true };
    if (path.endsWith("/lines/line-a/decision")) {
      workspace = { ...workspace, readyToSend: true, approvedCount: 1, estimateVersion: workspace.estimateVersion + 1, lines: [{ ...workspace.lines[0]!, state: "approved", version: workspace.lines[0]!.version + 1, canSave: false, canApprove: false, canRequestChanges: false }] };
      return workspace;
    }
    throw new Error(`Unexpected POST ${path}`);
  });
  const put = jest.fn(async (_path: string, body: Record<string, unknown>) => {
    workspace = { ...workspace, lines: [{ ...workspace.lines[0]!, draft: body.costs as CustomCostingWorkspace["lines"][number]["draft"], version: workspace.lines[0]!.version + 1 }] };
    return workspace;
  });
  runtimeMock.mockReturnValue({ runtime: { api: { authenticated: { get, put, post } } }, environment: { status: "ready", generation: 1, environment: { id: "test-env" } }, session: { generation: 1, status: "authenticated", session: actor("designer") } } as never);
  return { get, put, post, setWorkspace: (value: CustomCostingWorkspace) => { workspace = value; } };
}
async function mount(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  await render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>); return client;
}
beforeEach(() => jest.clearAllMocks());

it("requests a Designer with language, location and workload evidence before Client approval", async () => {
  const api = setup(costingWorkspace({ assignment: null, assignmentVersion: 0, canRequestDesigner: true, canReadCosts: false, lines: [{ ...costingLine, draft: null, canSave: false, canApprove: false, canRequestChanges: false, state: "awaiting_assignment" }] }));
  await mount(<CustomCostingPanel estimateId="estimate-a" session={actor("estimator_sales")} />);
  await fireEvent.press(await screen.findByRole("button", { name: "Request Designer costing" }));
  expect(await screen.findByText("Designer One · 3 active projects")).toBeTruthy();
  expect(screen.getByText("Preferred language matches")).toBeTruthy();
  expect(screen.getByText("Location: Kochi · Same location")).toBeTruthy();
  expect(screen.queryByLabelText("Kitchen Custom cabinet base cost (₹/SFT)")).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "Request costing from Designer One" }));
  await waitFor(() => expect(api.post).toHaveBeenCalledWith("/estimates/estimate-a/custom-costing/requests", expect.objectContaining({ designerId: "designer-one", expectedAssignmentVersion: 0, expectedSourceRevision: "estimate-source-a", idempotencyKey: expect.any(String) })));
});

it("lets a requested Designer accept, enter exact base cost and explicitly approve", async () => {
  const api = setup(costingWorkspace(), true);
  await mount(<CustomCostingInbox session={actor("designer")} />);
  await fireEvent.press(await screen.findByRole("button", { name: "Accept costing for Lake home" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Open costing for Lake home" }));
  const field = await screen.findByLabelText("Kitchen Custom cabinet base cost (₹/SFT)");
  await fireEvent.changeText(field, "234.56");
  expect(screen.getByRole("button", { name: "Approve custom cost for Custom cabinet" })).toBeDisabled();
  await fireEvent.press(screen.getByRole("button", { name: "Save costing for Custom cabinet" }));
  await waitFor(() => expect(api.put).toHaveBeenCalledWith("/estimates/estimate-a/custom-costing/lines/line-a", expect.objectContaining({ costs: { kind: "unit", baseCostPaise: 23456 }, expectedLineVersion: 2, expectedAssignmentVersion: 1, expectedSourceFingerprint: "source-a" })));
  await waitFor(() => expect(screen.getByRole("button", { name: "Approve custom cost for Custom cabinet" })).toBeEnabled());
  await fireEvent.press(screen.getByRole("button", { name: "Approve custom cost for Custom cabinet" }));
  expect(await screen.findByText("1 of 1 custom items approved.")).toBeTruthy();
  expect(api.post).toHaveBeenCalledWith("/estimates/estimate-a/custom-costing/lines/line-a/decision", expect.objectContaining({ decision: "approve", expectedLineVersion: 3 }));
  expect(api.get.mock.calls.every(([path]) => !path.startsWith("/leads/"))).toBe(true);
  expect(await screen.findByText("Base cost per SFT, before GST: ₹234.56")).toBeTruthy();
  expect(screen.queryByLabelText("Kitchen Custom cabinet base cost (₹/SFT)")).toBeNull();
  expect(screen.queryByRole("button", { name: "Save costing for Custom cabinet" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Approve custom cost for Custom cabinet" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Request changes for Custom cabinet" })).toBeNull();
});

it.each(["approved", "changes_requested"] as const)("shows a %s round as plain saved costs while a sibling item stays actionable", async state => {
  const api = setup(costingWorkspace({ requiredCount: 2, approvedCount: state === "approved" ? 1 : 0, lines: [
    { ...costingLine, state, draft: { kind: "unit", baseCostPaise: 100000 }, canSave: false, canApprove: false, canRequestChanges: false },
    { ...costingLine, lineId: "line-b", name: "Custom shelf", draft: { kind: "unit", baseCostPaise: 42125 } }
  ] }));
  await mount(<CustomCostingPanel estimateId="estimate-a" session={actor("designer")} />);
  expect(await screen.findByText("Base cost per SFT, before GST: ₹1,000.00")).toBeTruthy();
  expect(screen.queryByLabelText("Kitchen Custom cabinet base cost (₹/SFT)")).toBeNull();
  expect(screen.queryByLabelText("Kitchen Custom cabinet costing review notes")).toBeNull();
  for (const name of ["Save costing for Custom cabinet", "Approve custom cost for Custom cabinet", "Request changes for Custom cabinet"]) {
    expect(screen.queryByRole("button", { name })).toBeNull();
  }
  const sibling = screen.getByLabelText("Kitchen Custom shelf base cost (₹/SFT)");
  expect(sibling.props.value).toBe("421.25");
  expect(sibling.props.editable).toBe(true);
  expect(screen.getByRole("button", { name: "Save costing for Custom shelf" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Approve custom cost for Custom shelf" })).toBeEnabled();
  expect(api.post).not.toHaveBeenCalled();
  expect(api.put).not.toHaveBeenCalled();
});

it.each(["approved", "changes_requested"] as const)("keeps a %s row read-only when an older response still grants all actions", async state => {
  const api = setup(costingWorkspace({ requiredCount: 2, approvedCount: state === "approved" ? 1 : 0, lines: [
    { ...costingLine, state, draft: { kind: "unit", baseCostPaise: 100000 }, canSave: true, canApprove: true, canRequestChanges: true },
    { ...costingLine, lineId: "line-b", name: "Custom shelf", state: "stale", sourceFingerprint: "revised-source", draft: { kind: "unit", baseCostPaise: 42125 } }
  ] }));
  await mount(<CustomCostingPanel estimateId="estimate-a" session={actor("designer")} />);
  expect(await screen.findByText("Base cost per SFT, before GST: ₹1,000.00")).toBeTruthy();
  expect(screen.queryByLabelText("Kitchen Custom cabinet base cost (₹/SFT)")).toBeNull();
  expect(screen.queryByLabelText("Kitchen Custom cabinet costing review notes")).toBeNull();
  for (const name of ["Save costing for Custom cabinet", "Approve custom cost for Custom cabinet", "Request changes for Custom cabinet"]) {
    expect(screen.queryByRole("button", { name })).toBeNull();
  }
  expect(screen.getByLabelText("Kitchen Custom shelf base cost (₹/SFT)").props.editable).toBe(true);
  expect(screen.getByRole("button", { name: "Save costing for Custom shelf" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Request changes for Custom shelf" })).toBeEnabled();
  expect(api.post).not.toHaveBeenCalled();
  expect(api.put).not.toHaveBeenCalled();
});

it("shows completed In-house labour and material costs without editable fields", async () => {
  setup(costingWorkspace({ readyToSend: true, approvedCount: 1, lines: [{ ...costingLine, state: "approved", pricingMode: "in_house",
    components: [{ id: "component-a", name: "Cabinet unit", laborRequired: true, materialRequired: true }],
    draft: { kind: "components", components: [{ componentId: "component-a", laborCostPaise: 1025, materialCostPaise: 3050 }] },
    canSave: false, canApprove: false, canRequestChanges: false
  }] }));
  await mount(<CustomCostingPanel estimateId="estimate-a" session={actor("designer")} />);
  expect(await screen.findByText("Labour base cost per SFT, before GST: ₹10.25")).toBeTruthy();
  expect(screen.getByText("Material base cost per SFT, before GST: ₹30.50")).toBeTruthy();
  expect(screen.queryByLabelText("Kitchen Custom cabinet Cabinet unit labour base cost (₹/SFT)")).toBeNull();
  expect(screen.queryByLabelText("Kitchen Custom cabinet Cabinet unit material base cost (₹/SFT)")).toBeNull();
  expect(screen.queryByLabelText("Kitchen Custom cabinet costing review notes")).toBeNull();
  expect(screen.queryAllByRole("button")).toHaveLength(0);
});

it("shows the saved cost and releases local draft blocking when a refreshed round is closed", async () => {
  const api = setup(); const onDraftStateChange = jest.fn();
  const client = await mount(<CustomCostingPanel estimateId="estimate-a" session={actor("designer")} onDraftStateChange={onDraftStateChange} />);
  await fireEvent.changeText(await screen.findByLabelText("Kitchen Custom cabinet base cost (₹/SFT)"), "999.99");
  await waitFor(() => expect(onDraftStateChange).toHaveBeenLastCalledWith(true));
  api.setWorkspace(costingWorkspace({ readyToSend: true, approvedCount: 1, lines: [{ ...costingLine, state: "approved", version: 3,
    canSave: false, canApprove: false, canRequestChanges: false
  }] }));
  await act(async () => { await client.invalidateQueries(); });
  expect(await screen.findByText("Base cost per SFT, before GST: ₹100.00")).toBeTruthy();
  expect(screen.queryByLabelText("Kitchen Custom cabinet base cost (₹/SFT)")).toBeNull();
  expect(screen.queryByRole("button", { name: "Discard local cost edits for Custom cabinet" })).toBeNull();
  await waitFor(() => expect(onDraftStateChange).toHaveBeenLastCalledWith(false));
  expect(api.put).not.toHaveBeenCalled();
});

it("retries an uncertain cost save with the same original payload and key", async () => {
  const api = setup(); const original = api.put.getMockImplementation()!;
  api.put.mockRejectedValueOnce(new Error("connection lost"));
  await mount(<CustomCostingPanel estimateId="estimate-a" session={actor("designer")} />);
  await fireEvent.changeText(await screen.findByLabelText("Kitchen Custom cabinet base cost (₹/SFT)"), "150.25");
  await fireEvent.press(screen.getByRole("button", { name: "Save costing for Custom cabinet" }));
  const retry = await screen.findByRole("button", { name: "Retry saved costing request" });
  expect(screen.getByLabelText("Kitchen Custom cabinet base cost (₹/SFT)").props.value).toBe("150.25");
  api.put.mockImplementation(original);
  await fireEvent.press(retry);
  await waitFor(() => expect(api.put).toHaveBeenCalledTimes(2));
  expect(api.put.mock.calls[1]).toEqual(api.put.mock.calls[0]);
});

it("collects separate In-house labour and material costs without making up a split", async () => {
  const api = setup(costingWorkspace({ lines: [{ ...costingLine, pricingMode: "in_house", components: [{ id: "component-a", name: "Cabinet unit", laborRequired: true, materialRequired: true }], draft: null }] }));
  await mount(<CustomCostingPanel estimateId="estimate-a" session={actor("designer")} />);
  await fireEvent.changeText(await screen.findByLabelText("Kitchen Custom cabinet Cabinet unit labour base cost (₹/SFT)"), "10.25");
  await fireEvent.changeText(screen.getByLabelText("Kitchen Custom cabinet Cabinet unit material base cost (₹/SFT)"), "30.50");
  await fireEvent.press(screen.getByRole("button", { name: "Save costing for Custom cabinet" }));
  await waitFor(() => expect(api.put).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ costs: { kind: "components", components: [{ componentId: "component-a", laborCostPaise: 1025, materialCostPaise: 3050 }] } })));
});

it("keeps new publication and draft PDF blocked when costing is unapproved", async () => {
  setup(); const execute = jest.fn();
  const estimate = estimateFixture({ id: "estimate-a", status: "ready_for_client", lineItems: [{ ...lineFixture, customizationType: "custom" as const }] });
  await mount(<StaffEstimateLifecycle estimate={estimate} session={actor("estimator_sales")} disabled={false} execute={execute} />);
  await screen.findByText("Current Designer cost approval is required before a new Client publication.");
  expect(screen.getByRole("button", { name: "Send to Client" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Open saved proposal PDF" })).toBeDisabled();
  expect(execute).not.toHaveBeenCalled();
});

it("hides private work immediately when current access is denied", async () => {
  const api = setup(); api.put.mockRejectedValueOnce(new ApiError(403, "FORBIDDEN", "Assignment revoked"));
  await mount(<CustomCostingPanel estimateId="estimate-a" session={actor("designer")} />);
  await fireEvent.press(await screen.findByRole("button", { name: "Save costing for Custom cabinet" }));
  expect(await screen.findByText("Custom costing is unavailable for your current access.")).toBeTruthy();
  expect(screen.queryByLabelText("Kitchen Custom cabinet base cost (₹/SFT)")).toBeNull();
});

it("requires a reason before requesting custom scope changes", async () => {
  const api = setup(); await mount(<CustomCostingPanel estimateId="estimate-a" session={actor("designer")} />);
  await fireEvent.press(await screen.findByRole("button", { name: "Request changes for Custom cabinet" }));
  expect(await screen.findByText("Explain the changes needed before continuing.")).toBeTruthy(); expect(api.post).not.toHaveBeenCalled();
});
