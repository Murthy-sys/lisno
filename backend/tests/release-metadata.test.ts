import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { readReleaseMetadata } from "../src/config/release.js";

vi.mock("node:fs", async original => ({ ...await original<typeof import("node:fs")>(), readFileSync: vi.fn() }));
afterEach(() => vi.resetAllMocks());

describe("public build identity", () => {
  it("returns only safe validated identity fields", () => {
    const metadata = { schemaVersion: 1, component: "backend", releaseId: "a".repeat(64), artifactId: "b".repeat(64) };
    vi.mocked(readFileSync).mockReturnValue(JSON.stringify({ ...metadata, token: "private-value", url: "private-origin" }));
    expect(readReleaseMetadata()).toEqual(metadata);
  });
  it.each(["invalid json", JSON.stringify({ schemaVersion: 1, component: "backend", releaseId: "unverified-label" })])("rejects malformed metadata", content => {
    vi.mocked(readFileSync).mockReturnValue(content);
    expect(readReleaseMetadata()).toBeNull();
  });
  it("leaves development liveness available without a build", () => {
    vi.mocked(readFileSync).mockImplementation(() => { throw new Error("missing"); });
    expect(readReleaseMetadata()).toBeNull();
  });
});
