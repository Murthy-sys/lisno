import { beforeEach, describe, expect, it, vi } from "vitest";
import { resolvePmcOrderRouting } from "../src/services/pmc-client-payments/source.js";
import { readExecutionDateMode } from "../src/services/execution-date-mode.js";

vi.mock("../src/services/pmc-client-payments/source.js", () => ({ resolvePmcOrderRouting: vi.fn() }));
const routing = (overrides: Record<string, unknown> = {}) => ({
  available: true, classificationAvailable: true,
  lines: [
    { sourceLineItemKey: "finance-line", route: "lisno_finance" },
    { sourceLineItemKey: "pmc-line", route: "client_to_vendor" }
  ], ...overrides
}) as Awaited<ReturnType<typeof resolvePmcOrderRouting>>;

beforeEach(() => vi.mocked(resolvePmcOrderRouting).mockReset());
describe("issued execution date mode", () => {
  it("classifies the exact line within a mixed issued order", async () => {
    vi.mocked(resolvePmcOrderRouting).mockResolvedValue(routing());
    expect(await readExecutionDateMode("project-a", "order-a", "finance-line")).toBe("reference");
    expect(await readExecutionDateMode("project-a", "order-a", "pmc-line")).toBe("schedule");
    expect(resolvePmcOrderRouting).toHaveBeenCalledWith("project-a", "order-a", undefined);
  });
  it("keeps validated issued-line classification when financial milestone metadata is unavailable", async () => {
    vi.mocked(resolvePmcOrderRouting).mockResolvedValue(routing({ available: false }));
    expect(await readExecutionDateMode("project-a", "order-a", "finance-line")).toBe("reference");
    expect(await readExecutionDateMode("project-a", "order-a", "pmc-line")).toBe("schedule");
  });
  it.each([
    { classificationAvailable: false }, { lines: [] },
    { lines: [{ sourceLineItemKey: "finance-line", route: "lisno_finance" }, { sourceLineItemKey: "finance-line", route: "client_to_vendor" }] },
    { lines: [{ sourceLineItemKey: "finance-line", route: "unknown" }] }
  ])("does not grant reference semantics from incomplete or ambiguous routing %#", async overrides => {
    vi.mocked(resolvePmcOrderRouting).mockResolvedValue(routing(overrides));
    expect(await readExecutionDateMode("project-a", "order-a", "finance-line")).toBe("unavailable");
  });
  it("does not resolve an absent identity or substitute another issued line", async () => {
    expect(await readExecutionDateMode("", "order-a", "finance-line")).toBe("unavailable");
    expect(await readExecutionDateMode("project-a", "order-a", "")).toBe("unavailable");
    expect(resolvePmcOrderRouting).not.toHaveBeenCalled();
    vi.mocked(resolvePmcOrderRouting).mockResolvedValue(routing());
    expect(await readExecutionDateMode("project-b", "order-b", "missing-line")).toBe("unavailable");
    expect(resolvePmcOrderRouting).toHaveBeenCalledWith("project-b", "order-b", undefined);
  });
});
