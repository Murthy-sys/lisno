import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import { AUTHORIZATION_POLICY_VERSION, PERMISSION_CODES } from "../../contracts/authorization";
import type { AuthenticatedSession } from "../../contracts/session";
import { useInvalidateEvent } from "../../core/query/useInvalidation";
import { useConfiguredRuntime } from "../../runtime/RuntimeProvider";
import { signedDesignSignoff } from "../design-plans/designSignoff.test-support";
import { ProcurementApprovalScreen } from "./ProcurementApprovalScreen";

jest.mock("../../navigation/AdaptiveAppScaffold", () => ({ useScaffoldNavigationGuard: () => null }));
jest.mock("../../runtime/RuntimeProvider", () => ({ useConfiguredRuntime: jest.fn() }));
jest.mock("../../core/query/useInvalidation", () => ({ useInvalidateEvent: jest.fn() }));
const get = jest.fn(); const post = jest.fn(); const refresh = jest.fn(async () => undefined);
const sessionFor = (role: "super_admin" | "finance_head") => ({ user: { id: `${role}-a`, role }, authorization: { role, policyVersion: AUTHORIZATION_POLICY_VERSION, permissions: PERMISSION_CODES } }) as unknown as AuthenticatedSession;
const item = { awardId: "award-a", projectId: "project-a", mainBasketId: "basket-a", enquiryId: "enquiry-a", projectName: "Project A", basketName: "Painting", vendorName: "Vendor A", grossPaise: 6000000, slot: "finance_head", status: "pending_approvals" };
const baseAward = { designSignoff: signedDesignSignoff, id: "award-a", projectId: "project-a", mainBasketId: "basket-a", enquiryId: "enquiry-a", version: 6, proposalRevisionId: "proposal-2", status: "pending_approvals", lines: [], approvals: [] as Array<{ actorId: string; slot: string; decision: string }>, proposal: { revision: 2, totals: { netPaise: 6000000, gstPaise: 0, totalPaise: 6000000 }, approvedEstimatePaise: 5000000, committedNetPaise: 0, milestones: [{ id: "advance", name: "Advance", basisPoints: 2000, amountPaise: 1200000, reviewerSlots: ["finance_head"] }], requiredSlots: ["finance_head"] } };
async function mount(role: "super_admin" | "finance_head" = "super_admin") {
 const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } } });
 return { ...await render(<QueryClientProvider client={client}><ProcurementApprovalScreen session={sessionFor(role)} /></QueryClientProvider>), client };
}
beforeEach(() => {
 jest.clearAllMocks();
 jest.mocked(useInvalidateEvent).mockReturnValue(refresh);
 jest.mocked(useConfiguredRuntime).mockReturnValue({ environment: { environment: { id: "test" }, status: "ready", generation: 1 }, session: { generation: 1 }, runtime: { api: { authenticated: { get, post, put: jest.fn(), patch: jest.fn(), delete: jest.fn() } }, transfers: {} } } as unknown as ReturnType<typeof useConfiguredRuntime>);
});
it.each(["super_admin", "finance_head"] as const)("submits the explicit Finance slot for %s", async role => {
 get.mockImplementation(async (path: string) => path === "/work-order-approvals" ? [item] : baseAward); post.mockResolvedValue(baseAward);
 const view = await mount(role);
 await fireEvent.press(await view.findByRole("radio", { name: /Vendor A · Finance ·/ }));
 await fireEvent.press(await view.findByRole("button", { name: "Approve award revision" }));
 await waitFor(() => expect(post).toHaveBeenCalledWith("/work-order-approvals/award-a/decision", expect.objectContaining({ slot: "finance_head", expectedVersion: 6, proposalRevisionId: "proposal-2", decision: "approve" })));
 await waitFor(() => expect(refresh).toHaveBeenCalled());
 await waitFor(() => expect(view.getByRole("button", { name: "Approve award revision" }).props.accessibilityState.disabled).toBe(false));
 expect(post.mock.calls[0][1]).not.toHaveProperty("actorId");
});
it("keeps Finance and Budget override separate and requires an override reason", async () => {
 const award = { ...baseAward, proposal: { ...baseAward.proposal, requiredSlots: ["finance_head", "budget_override"] } };
 get.mockImplementation(async (path: string) => path === "/work-order-approvals" ? [item, { ...item, slot: "budget_override" }] : award); post.mockResolvedValue(award);
 const view = await mount();
 expect(await view.findByRole("radio", { name: /Vendor A · Finance ·/ })).toBeTruthy();
 await fireEvent.press(await view.findByRole("radio", { name: /Vendor A · Budget override ·/ }));
 expect(await view.findByText("Finance and Budget override require decisions from different people.")).toBeTruthy();
 expect(view.getByRole("button", { name: "Approve award revision" }).props.accessibilityState.disabled).toBe(true);
 await fireEvent.changeText(view.getByLabelText("Award approval reason"), "Approve the additional allocation");
 await fireEvent.press(view.getByRole("button", { name: "Approve award revision" }));
 await waitFor(() => expect(post).toHaveBeenCalledWith("/work-order-approvals/award-a/decision", expect.objectContaining({ slot: "budget_override", reason: "Approve the additional allocation" })));
 await waitFor(() => expect(refresh).toHaveBeenCalled());
 await waitFor(() => expect(view.getByLabelText("Award approval reason").props.value).toBe(""));
});
it.each(["super_admin-a", "super_admin-b"])("refreshes an open Finance decision after another slot is decided by %s", async actorId => {
 let award = { ...baseAward, proposal: { ...baseAward.proposal, requiredSlots: ["finance_head", "budget_override"] } };
 get.mockImplementation(async (path: string) => path === "/work-order-approvals" ? [item] : award);
 const view = await mount();
 await fireEvent.press(await view.findByRole("radio", { name: /Vendor A · Finance ·/ }));
 await view.findByRole("button", { name: "Approve award revision" });
 award = { ...award, version: 7, approvals: [{ actorId, slot: "budget_override", decision: "approve" }] };
 await act(async () => { await view.client.invalidateQueries(); });
 const button = view.getByRole("button", { name: "Approve award revision" });
 if (actorId === "super_admin-a") {
  expect(await view.findByText("You already decided another approval slot on this proposal. A different eligible reviewer must decide this slot.")).toBeTruthy();
  expect(button.props.accessibilityState.disabled).toBe(true);
  await fireEvent.press(button);
  expect(post).not.toHaveBeenCalled();
 } else {
  expect(button.props.accessibilityState.disabled).toBe(false);
  expect(view.queryByText("You already decided another approval slot on this proposal. A different eligible reviewer must decide this slot.")).toBeNull();
 }
});
