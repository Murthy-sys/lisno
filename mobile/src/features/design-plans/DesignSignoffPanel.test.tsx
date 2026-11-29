import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { ApiError, ApiProtocolError } from "../../core/http/apiClient";
import { useConfiguredRuntime } from "../../runtime/RuntimeProvider";
import type { MobileRuntime } from "../../runtime/createRuntime";
import { DesignSignoffPanel } from "./DesignSignoffPanel";
import { signOffDesign } from "./designPlanApi";
import { currentProcurementSignoff, parseDesignSignoff } from "./designSignoffModel";
import { taskSchema } from "./designPlanModel";
import { session, task } from "./__tests__/fixtures";
import { pendingDesignSignoff as pending, signedDesignSignoff as signed } from "./designSignoff.test-support";
import type { DesignSignoffCommand, DesignSignoffView } from "../../../../shared/projects/designSignoff";

jest.mock("../../runtime/RuntimeProvider", () => ({ useConfiguredRuntime: jest.fn() }));
jest.mock("../../core/query/useInvalidation", () => ({ useInvalidateEvent: () => jest.fn(async () => undefined) }));
jest.mock("../../navigation/AdaptiveAppScaffold", () => ({ useScaffoldNavigationGuard: () => null }));
const post = jest.fn();
let client: QueryClient;
const input: DesignSignoffCommand = { expectedReviewRoundId: "design-review-a", expectedDesignPlanVersion: 3, expectedDesignLifecycleVersion: 8,
  expectedSourceDigest: "approved-design-source-a", expectedAssignmentDigest: "assignment-a", confirmation: true, note: "Ready", idempotencyKey: "signoff-key-1234" };
const runtime = { api: { authenticated: { post } } } as unknown as MobileRuntime;
function context(generation = 1) {
  jest.mocked(useConfiguredRuntime).mockReturnValue({ runtime, environment: { environment: { id: "env-a" }, generation }, session: { generation: 1 } } as never);
}
const panel = (view: DesignSignoffView | undefined = pending) => <QueryClientProvider client={client}><DesignSignoffPanel projectId="project-a" estimateId="estimate-a" view={view} session={session} /></QueryClientProvider>;
beforeEach(() => { jest.clearAllMocks(); client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } }); context(); post.mockResolvedValue(signed); });
afterEach(async () => { await cleanup(); client.clear(); });

it("requires confirmation, submits exact approved source once and displays separate signature history", async () => {
  await render(panel());
  expect(screen.getByRole("button", { name: "Sign off design" })).toBeDisabled();
  await fireEvent.changeText(screen.getByLabelText("Designer signoff note (optional)"), "Reviewed current plans");
  await fireEvent.press(screen.getByRole("checkbox", { name: /I confirm/ }));
  await fireEvent.press(screen.getByRole("button", { name: "Sign off design" }));
  await screen.findByText("Design signed off");
  expect(post).toHaveBeenCalledTimes(1);
  expect(post).toHaveBeenCalledWith("/projects/project-a/design-plan/signoff", expect.objectContaining({ ...input, note: "Reviewed current plans", idempotencyKey: expect.any(String) }));
  expect(screen.getByText(/Client design approval recorded/)).toBeTruthy();
  expect(screen.getByText(/Signed by Responsible Designer/)).toBeTruthy();
});

it("retries an uncertain response with the same frozen command and retains the note", async () => {
  post.mockRejectedValueOnce(new Error("Lost response"));
  await render(panel());
  await fireEvent.changeText(screen.getByLabelText("Designer signoff note (optional)"), "Keep this note");
  await fireEvent.press(screen.getByRole("checkbox", { name: /I confirm/ }));
  await fireEvent.press(screen.getByRole("button", { name: "Sign off design" }));
  await screen.findByRole("button", { name: "Retry saved Design request" });
  expect(screen.getByLabelText("Designer signoff note (optional)").props.value).toBe("Keep this note");
  await fireEvent.press(screen.getByRole("button", { name: "Retry saved Design request" }));
  await screen.findByText("Design signed off");
  expect(post.mock.calls[1]).toEqual(post.mock.calls[0]);
});

it("keeps signoff saved if refreshing dependent views fails", async () => {
  jest.spyOn(client, "invalidateQueries").mockRejectedValue(new Error("Refresh failed"));
  await render(panel());
  await fireEvent.press(screen.getByRole("checkbox", { name: /I confirm/ }));
  await fireEvent.press(screen.getByRole("button", { name: "Sign off design" }));
  await screen.findByText("Design signed off");
  await screen.findByText(/The change was saved/);
  expect(screen.queryByRole("button", { name: "Sign off design" })).toBeNull();
  expect(post).toHaveBeenCalledTimes(1);
});

it("requires a new confirmation after the approved design changes", async () => {
  const rendered = await render(panel());
  await fireEvent.press(screen.getByRole("checkbox", { name: /I confirm/ }));
  await rendered.rerender(panel({ ...pending, source: { ...pending.source!, sourceDigest: "new-source" } }));
  expect(screen.getByRole("button", { name: "Sign off design" })).toBeDisabled();
  await fireEvent.press(screen.getByRole("button", { name: "Review current approved design" }));
  expect(screen.getByRole("checkbox", { name: /I confirm/ })).not.toBeChecked();
  expect(post).not.toHaveBeenCalled();
});

it("offers no signing action to a different Designer or for missing readiness", async () => {
  const rendered = await render(panel({ ...pending, responsibleDesigner: { id: "designer-b", name: "Other Designer" } }));
  expect(screen.queryByRole("button", { name: "Sign off design" })).toBeNull();
  await rendered.rerender(<QueryClientProvider client={client}><DesignSignoffPanel projectId="project-a" estimateId="estimate-a" view={undefined} session={session} /></QueryClientProvider>);
  expect(screen.queryByRole("button", { name: "Sign off design" })).toBeNull();
  await rendered.rerender(panel({ ...pending, state: "source_issue", source: null, canSignOff: false }));
  expect(screen.queryByRole("button", { name: "Sign off design" })).toBeNull();
});

it("hides private signoff content after an authorization denial", async () => {
  post.mockRejectedValueOnce(new ApiError(403, "FORBIDDEN", "Changed assignment"));
  await render(panel());
  await fireEvent.press(screen.getByRole("checkbox", { name: /I confirm/ }));
  await fireEvent.press(screen.getByRole("button", { name: "Sign off design" }));
  await screen.findByText(/unavailable for your current access/);
  expect(screen.queryByText(/Responsible Designer:/)).toBeNull();
});

it("discards a response owned by an old environment generation", async () => {
  let resolve!: (value: DesignSignoffView) => void;
  post.mockImplementationOnce(() => new Promise<DesignSignoffView>(done => { resolve = done; }));
  const rendered = await render(panel());
  await fireEvent.press(screen.getByRole("checkbox", { name: /I confirm/ }));
  await fireEvent.press(screen.getByRole("button", { name: "Sign off design" }));
  context(2); await rendered.rerender(panel());
  await act(async () => resolve(signed));
  expect(screen.queryByText("Design signed off")).toBeNull();
  expect(screen.getByRole("checkbox", { name: /I confirm/ })).not.toBeChecked();
});

it("rejects cross-project, cross-source and malformed signoff acknowledgements", async () => {
  for (const value of [{ ...signed, projectId: "project-b" }, { ...signed, signoff: { ...signed.signoff!, sourceDigest: "other-source" } }, { ...signed, signoff: null }]) {
    post.mockResolvedValue(value); await expect(signOffDesign(runtime, "project-a", "estimate-a", input)).rejects.toThrow(ApiProtocolError);
  }
  expect(() => parseDesignSignoff(signed, "project-b")).toThrow(ApiProtocolError);
  expect(taskSchema.safeParse({ ...task, designSignoff: { ...pending, estimateId: "estimate-b" } }).success).toBe(false);
  expect(currentProcurementSignoff({ ...pending, procurementAllowed: true }, "project-a")).toBeNull();
  expect(currentProcurementSignoff(undefined, "project-a")).toBeNull();
});
