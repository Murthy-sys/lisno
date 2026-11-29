import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Text, View } from "react-native";
import { AUTHORIZATION_POLICY_VERSION, PERMISSION_CODES } from "../../contracts/authorization";
import type { AuthenticatedSession } from "../../contracts/session";
import { ApiError } from "../../core/http/apiClient";
import { useConfiguredRuntime } from "../../runtime/RuntimeProvider";
import { Button } from "../../ui/primitives";
import { pendingDesignSignoff, signedDesignSignoff } from "../design-plans/designSignoff.test-support";
import { ProcurementSignoffNotice, useProcurementContext, withProcurementSignoff } from "./procurementNative";
import { ProcurementApprovalScreen } from "./ProcurementApprovalScreen";

jest.mock("../../runtime/RuntimeProvider", () => ({ useConfiguredRuntime: jest.fn() }));
jest.mock("../../navigation/AdaptiveAppScaffold", () => ({ useScaffoldNavigationGuard: () => null }));
jest.mock("../../core/query/useInvalidation", () => ({ useInvalidateEvent: () => jest.fn(async () => undefined) }));
const session = { user: { id: "procurement-a", role: "procurement" }, authorization: { role: "procurement", policyVersion: AUTHORIZATION_POLICY_VERSION, permissions: PERMISSION_CODES } } as unknown as AuthenticatedSession;
const get = jest.fn(); const post = jest.fn();
let client: QueryClient;
beforeEach(() => {
  jest.clearAllMocks(); client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  jest.mocked(useConfiguredRuntime).mockReturnValue({ environment: { environment: { id: "env-a" }, status: "ready", generation: 1 }, session: { generation: 1 }, runtime: { api: { authenticated: { get, post } }, transfers: {} } } as never);
});
afterEach(async () => { await cleanup(); client.clear(); });

function Scope({ projectId = "project-a" }: { projectId?: string }) {
  const c = useProcurementContext(session, projectId);
  const savedOrder = withProcurementSignoff(c, projectId, signedDesignSignoff);
  return <View><ProcurementSignoffNotice view={c.designSignoff} checking={c.signoffChecking} />
    <Button label="Create project order" disabled={!c.can("POST /procurement/projects/:projectId/purchase-orders")} onPress={() => post("new-order")} />
    <Button label="Update saved order" disabled={!savedOrder.can("PATCH /procurement/projects/:projectId/purchase-orders/:orderId")} onPress={() => post("update-order")} />
    <Text>{c.can("GET /procurement/projects/:projectId/purchase-orders") ? "Order history available" : "History denied"}</Text>
    <Button label="Refresh readiness" onPress={() => void client.invalidateQueries()} />
  </View>;
}
it.each([undefined, pendingDesignSignoff, { ...signedDesignSignoff, projectId: "project-b" }])("keeps history readable while missing, unsigned or mismatched signoff disables new work", async designSignoff => {
  get.mockResolvedValue({ projectId: "project-a", designSignoff });
  await render(<QueryClientProvider client={client}><Scope /></QueryClientProvider>);
  await waitFor(() => expect(get).toHaveBeenCalled());
  await waitFor(() => expect(screen.queryByText("Checking designer signoff")).toBeNull());
  expect(screen.getByRole("button", { name: "Create project order" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Update saved order" })).toBeDisabled();
  expect(screen.getByText("Order history available")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Create project order" })); expect(post).not.toHaveBeenCalled();
});
it("enables current signed work, then fails closed after a readiness refresh error", async () => {
  get.mockResolvedValue({ projectId: "project-a", designSignoff: signedDesignSignoff });
  await render(<QueryClientProvider client={client}><Scope /></QueryClientProvider>);
  await waitFor(() => expect(screen.getByRole("button", { name: "Create project order" })).toBeEnabled());
  get.mockRejectedValue(new ApiError(503, "UNAVAILABLE", "Refresh failed"));
  await fireEvent.press(screen.getByRole("button", { name: "Refresh readiness" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Create project order" })).toBeDisabled());
  await screen.findByText("Designer signoff unavailable");
  expect(screen.getByRole("button", { name: "Update saved order" })).toBeDisabled();
  expect(screen.getByText("Order history available")).toBeTruthy();
});
it("gates the approval queue's project while retaining its frozen commercial details", async () => {
  const item = { awardId: "award-a", projectId: "project-a", mainBasketId: "basket-a", enquiryId: "enquiry-a", projectName: "Project A", basketName: "Carpentry", vendorName: "Vendor A", grossPaise: 120000, slot: "procurement", status: "pending_approvals" };
  const award = { id: "award-a", projectId: "project-a", mainBasketId: "basket-a", enquiryId: "enquiry-a", designSignoff: pendingDesignSignoff,
    version: 6, proposalRevisionId: "proposal-a", status: "pending_approvals", approvals: [], lines: [],
    proposal: { revision: 2, totals: { netPaise: 100000, gstPaise: 20000, totalPaise: 120000 }, approvedEstimatePaise: 130000, committedNetPaise: 0, milestones: [], requiredSlots: ["procurement"] } };
  get.mockImplementation(async path => path === "/work-order-approvals" ? [item] : award);
  await render(<QueryClientProvider client={client}><ProcurementApprovalScreen session={session} /></QueryClientProvider>);
  await fireEvent.press(await screen.findByRole("radio", { name: /Project A/ }));
  await screen.findByText("Awaiting designer signoff");
  expect(screen.getByText(/Proposal 2/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Approve award revision" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Reject award revision" })).toBeNull();
  expect(post).not.toHaveBeenCalled();
});
it("allows pure previews and global vendor actions without turning an unsigned project into an eligible write", async () => {
  function Capabilities() {
    const base = useProcurementContext(session);
    const c = withProcurementSignoff(base, "project-a", pendingDesignSignoff);
    return <Text>{JSON.stringify({ preview: c.can("POST /procurement/projects/:projectId/purchase-order-mode-previews"), vendor: c.can("POST /procurement/vendors"), write: c.can("POST /procurement/projects/:projectId/items") })}</Text>;
  }
  await render(<QueryClientProvider client={client}><Capabilities /></QueryClientProvider>);
  expect(screen.getByText('{"preview":true,"vendor":true,"write":false}')).toBeTruthy();
});
