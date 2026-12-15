import express from "express";
import request from "supertest";
import { expect, it, vi } from "vitest";

const identity = vi.hoisted(() => ({ schemaVersion: 1 as const, component: "backend" as const, releaseId: "a".repeat(64), artifactId: "b".repeat(64) }));
vi.mock("../src/config/release.js", () => ({ readReleaseMetadata: vi.fn(() => ({ ...identity })) }));
import { createHealthRouter } from "../src/routes/health.js";
import { readReleaseMetadata } from "../src/config/release.js";

it("keeps the loaded process identity when build metadata changes", async () => {
  const app = express().use(createHealthRouter("c".repeat(64)));
  vi.mocked(readReleaseMetadata).mockReturnValue({ ...identity, releaseId: "d".repeat(64) });
  const response = await request(app).get("/health").expect(200);
  expect(response.body).toEqual({ data: { status: "ok", release: identity, runtimeIdentity: "c".repeat(64) } });
  expect(response.headers["cache-control"]).toBe("no-store");
  expect(readReleaseMetadata).toHaveBeenCalledTimes(1);
});
