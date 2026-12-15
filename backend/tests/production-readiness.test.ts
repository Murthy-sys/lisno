import { EventEmitter } from "node:events";
import { request } from "node:http";
import { mongo } from "mongoose";
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("node:http", async original => ({ ...await original<typeof import("node:http")>(), request: vi.fn() }));
afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); });
import { loadEnvironment, resolveRuntimeFeatures } from "../src/config/env.js";
import { checkProductionReadiness, probeAssistantReadiness, probeDatabaseReadiness, renderDeploymentIdentity, type ReadinessProbes } from "../src/operations/production-readiness.js";

const input = { JWT_SECRET: "readiness-fixture-secret-at-least-32-characters", OCR_WORKER_TOKEN: "readiness-fixture-worker-at-least-32-characters" };
const withMail = () => loadEnvironment({ ...input, SENDGRID_API_KEY: "fixture-mail-key", SENDGRID_FROM: "sender@example.test", PUBLIC_FRONTEND_URL: "https://app.example.test" });
const pending = { executionDeliveriesDue: 4, authorizedVendorIntentsDue: 2, assistantRunsDue: 3, overdueExecutionObligations: 5,
  eligibleReportingCursors: 6, executionAssignmentsToScan: 7, keyCollectionAppointmentCandidates: 8 };
function probes(overrides: Partial<ReadinessProbes> = {}): ReadinessProbes {
  return { assistant: vi.fn(async () => true), database: vi.fn(async () => pending), releaseId: () => "a".repeat(64),
    now: () => new Date("2026-12-15T12:00:00.000Z"), ...overrides };
}

describe("standard runtime feature defaults", () => {
  it.each(["development", "production"])("enables the same standard features in %s", NODE_ENV => {
    const env = loadEnvironment({ ...input, NODE_ENV });
    expect(resolveRuntimeFeatures(env)).toEqual({ materialConfiguration: true, askLisno: true, projectChatAI: true, chatAttachments: true, executionReminders: true, keyCollectionReminders: true, vendorAccessDelivery: true });
  });
  it.each([
    ["askLisno", "ASK_LISNO_ENABLED"], ["projectChatAI", "PROJECT_CHAT_AI_ENABLED"],
    ["chatAttachments", "CHAT_ATTACHMENTS_ENABLED"], ["executionReminders", "EXECUTION_REMINDERS_ENABLED"],
    ["keyCollectionReminders", "KEY_COLLECTION_REMINDERS_ENABLED"], ["vendorAccessDelivery", "VENDOR_ACCESS_DELIVERY_ENABLED"]
  ] as const)(
    "preserves an explicit operational pause for %s", (feature, environmentKey) => {
      const env = loadEnvironment({ ...input, [environmentKey]: "false" });
      expect(resolveRuntimeFeatures(env)[feature]).toBe(false);
    });
});

describe("read-only production readiness", () => {
  it("reports safe aggregate candidates and actual dependencies without starting workers", async () => {
    const dependencies = probes();
    const result = await checkProductionReadiness(withMail(), dependencies);
    expect(result).toMatchObject({ ready: true, releaseId: "a".repeat(64), checkedAt: "2026-12-15T12:00:00.000Z",
      pending, pendingEstimate: "candidates_not_delivery_forecast", failures: [], dependencies: { assistant: true, database: true, mailConfigured: true } });
    expect(dependencies.database).toHaveBeenCalledOnce();
    expect(JSON.stringify(result)).not.toContain("fixture-mail-key");
    expect(JSON.stringify(result)).not.toContain("example.test");
  });
  it("fails a full release when one intended standard feature is paused", async () => {
    const env = withMail();
    const result = await checkProductionReadiness({ ...env, EXECUTION_REMINDERS_ENABLED: "false" }, probes());
    expect(result.ready).toBe(false);
    expect(result.failures).toEqual(["FEATURE_PAUSED:executionReminders"]);
  });
  it("does not confuse built-in assistant availability or configured intent with dependency readiness", async () => {
    const result = await checkProductionReadiness(loadEnvironment(input), probes({ assistant: async () => false }));
    expect(result.features.askLisno).toBe(true);
    expect(result.failures).toEqual(["ASSISTANT_NOT_READY", "MAIL_NOT_CONFIGURED"]);
  });
  it("redacts probe failures and does not fabricate zero pending work", async () => {
    const result = await checkProductionReadiness(withMail(), probes({ database: async () => { throw new Error("mongodb://private:secret@host"); },
      assistant: async () => { throw new Error("private-token"); }, releaseId: () => null }));
    expect(result.pending).toBeNull();
    expect(result.failures).toEqual(["RELEASE_ID_UNAVAILABLE", "ASSISTANT_NOT_READY", "DATABASE_OR_PENDING_SCAN_UNAVAILABLE"]);
    expect(JSON.stringify(result)).not.toMatch(/private|secret|mongodb/u);
  });
  it.each([undefined, "https://public.example.test", "http://10.1.2.3:8080"])("rejects unsafe or absent assistant endpoint before transport: %s", async url => {
    expect(await probeAssistantReadiness({ ...withMail(), ASSISTANT_SERVICE_URL: url, ASSISTANT_SERVICE_TOKEN: "a".repeat(40) })).toBe(false);
  });
});


describe("private assistant health transport", () => {
  it.each([
    { code: 200, body: '{"status":"ready","mode":"rules","protocolVersion":1}', expected: true },
    { code: 302, body: '', expected: false },
    { code: 401, body: '', expected: false },
    { code: 200, body: '{"status":"ready","mode":"rules","protocolVersion":2}', expected: false },
    { code: 200, body: 'x'.repeat(1025), expected: false }
  ])("checks status/protocol/size: $code -> $expected", async ({ code, body, expected }) => {
    const outgoing = new EventEmitter() as EventEmitter & { end: () => void; destroy: () => void };
    outgoing.destroy = vi.fn();
    vi.mocked(request).mockImplementation(((url: URL, options: unknown, callback: (response: unknown) => void) => {
      outgoing.end = () => queueMicrotask(() => {
        const response = Object.assign(new EventEmitter(), { statusCode: code });
        callback(response);
        response.emit("data", Buffer.from(body));
        response.emit("end");
      });
      return outgoing;
    }) as never);
    const env = { ...withMail(), ASSISTANT_SERVICE_URL: "http://127.0.0.1:8080", ASSISTANT_SERVICE_TOKEN: "s".repeat(40) };
    expect(await probeAssistantReadiness(env)).toBe(expected);
    expect(request).toHaveBeenCalledOnce();
    expect(vi.mocked(request).mock.calls[0]?.[0]).toEqual(new URL("http://127.0.0.1:8080/health/ready"));
    expect(vi.mocked(request).mock.calls[0]?.[1]).toMatchObject({ method: "GET", agent: false });
    expect(outgoing.destroy).toHaveBeenCalledOnce();
  });
});


describe("database readiness inventory", () => {
  it.each([true, false])("uses only read operations and requires transactions: replica=$replica", async replica => {
    const command = vi.fn(async value => value.hello ? (replica ? { setName: "test-rs" } : {}) : { ok: 1 });
    const countDocuments = vi.fn(async (_filter: unknown, _options: unknown) => 2);
    const collection = vi.fn(() => ({ countDocuments }));
    const close = vi.fn(async () => undefined);
    vi.spyOn(mongo, "MongoClient").mockImplementation(class {
      connect = vi.fn(async () => undefined);
      db = () => ({ command, collection });
      close = close;
    } as never);
    const at = new Date("2026-12-15T12:00:00Z");
    if (replica) {
      expect(await probeDatabaseReadiness(withMail(), at)).toEqual(Object.fromEntries(Object.keys(pending).map(key => [key, 2])));
      expect(collection).toHaveBeenCalledTimes(7);
      expect(countDocuments.mock.calls[2]?.[0]).toEqual({ $or: [
        { status: { $in: ["waiting_for_human", "ready"] }, eligibleAt: { $lte: at.toISOString() } },
        { status: "leased", leaseUntil: { $lte: at.toISOString() } }
      ] });
      expect(countDocuments.mock.calls[0]?.[0]).toMatchObject({ $or: [
        { deliveryStatus: { $in: ["pending", "unavailable"] }, nextAttemptAt: { $lte: at } },
        { deliveryStatus: "sending", leaseExpiresAt: { $lte: at } }
      ] });
      expect(countDocuments).toHaveBeenCalledWith(expect.any(Object), { maxTimeMS: 5000 });
    } else {
      await expect(probeDatabaseReadiness(withMail(), at)).rejects.toThrow("TRANSACTION_CAPABILITY_REQUIRED");
      expect(collection).not.toHaveBeenCalled();
    }
    expect(command.mock.calls).toEqual([[{ ping: 1 }], [{ hello: 1 }]]);
    expect(close).toHaveBeenCalledOnce();
  });
});


describe("host-bound readiness evidence", () => {
  it("returns only validated host identity and an opaque runtime stamp", async () => {
    const env = { ...withMail(), RENDER_SERVICE_ID: "srv-abc123", RENDER_EXTERNAL_URL: "https://lisno.example.test/" };
    const report = await checkProductionReadiness(env, probes());
    expect(report.deployment).toEqual({ serviceId: "srv-abc123", publicOrigin: "https://lisno.example.test" });
    expect(report.runtimeIdentity).toMatch(/^[a-f0-9]{64}$/u);
    expect(JSON.stringify(report)).not.toContain(env.JWT_SECRET);
    expect(JSON.stringify(report)).not.toContain("fixture-mail-key");
  });
  it.each([
    "http://lisno.example.test", "https://user:secret@lisno.example.test", "https://lisno.example.test/path",
    "https://lisno.example.test/?token=secret", "https://lisno.example.test/#secret", " https://lisno.example.test", "not-a-url"
  ])("does not print invalid host origin %s", value => {
    expect(renderDeploymentIdentity({ RENDER_SERVICE_ID: "secret-value", RENDER_EXTERNAL_URL: value }))
      .toEqual({ serviceId: null, publicOrigin: null });
  });
  it("cannot substitute a local report for host evidence", () => {
    expect(renderDeploymentIdentity({})).toEqual({ serviceId: null, publicOrigin: null });
  });
  it("distinguishes raw and launcher-sanitized environment even when feature intent matches", async () => {
    const raw = { ...withMail(), ASSISTANT_SERVICE_URL: "http://127.0.0.1:8080", ASSISTANT_SERVICE_TOKEN: "s".repeat(40) };
    const sanitized = { ...raw, ASSISTANT_SERVICE_URL: "", ASSISTANT_SERVICE_TOKEN: "" };
    const first = await checkProductionReadiness(raw, probes());
    const second = await checkProductionReadiness(sanitized, probes());
    expect(first.features).toEqual(second.features);
    expect(first.runtimeIdentity).not.toBe(second.runtimeIdentity);
    expect(JSON.stringify(first)).not.toContain(raw.ASSISTANT_SERVICE_TOKEN);
  });
  it("binds the host fields into the opaque runtime stamp", async () => {
    const raw = { ...withMail(), RENDER_SERVICE_ID: "srv-first", RENDER_EXTERNAL_URL: "https://first.example.test" };
    const first = await checkProductionReadiness(raw, probes());
    const second = await checkProductionReadiness({ ...raw, RENDER_SERVICE_ID: "srv-second" }, probes());
    expect(first.runtimeIdentity).not.toBe(second.runtimeIdentity);
  });
});
