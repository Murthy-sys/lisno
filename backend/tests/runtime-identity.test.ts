import { describe, expect, it } from "vitest";
import { loadEnvironment } from "../src/config/env.js";
import { runtimeIdentity } from "../src/config/runtime-identity.js";

const input = { JWT_SECRET: "runtime-identity-fixture-secret-long-enough", OCR_WORKER_TOKEN: "runtime-identity-fixture-worker-long-enough" };
describe("process configuration identity", () => {
  it("uses the same identity for equal effective configuration across environments", () => {
    expect(runtimeIdentity(loadEnvironment({ ...input, NODE_ENV: "production" })))
      .toBe(runtimeIdentity(loadEnvironment({ ...input, NODE_ENV: "development" })));
  });
  it("detects launcher-stripped dependencies and operational pauses without exposing values", () => {
    const env = loadEnvironment({ ...input, ASSISTANT_SERVICE_URL: "http://127.0.0.1:8080", ASSISTANT_SERVICE_TOKEN: "a".repeat(40) });
    const identity = runtimeIdentity(env);
    expect(identity).toMatch(/^[a-f0-9]{64}$/);
    expect(runtimeIdentity({ ...env, ASSISTANT_SERVICE_URL: "", ASSISTANT_SERVICE_TOKEN: "" })).not.toBe(identity);
    expect(runtimeIdentity({ ...env, ASK_LISNO_ENABLED: "false" })).not.toBe(identity);
    expect(runtimeIdentity({ ...env, JWT_SECRET: "different-secret" })).not.toBe(identity);
  });
});
