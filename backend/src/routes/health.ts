import { Router } from "express";
import { readReleaseMetadata } from "../config/release.js";

// A running process must never claim artifacts written by a later rebuild.
const release = readReleaseMetadata();

export function createHealthRouter(runtimeIdentity?: string) {
  const router = Router();
  const identity = typeof runtimeIdentity === "string" && /^[a-f0-9]{64}$/.test(runtimeIdentity) ? runtimeIdentity : null;
  router.get("/health", (_request, response) => {
    response.set("Cache-Control", "no-store");
    response.status(200).json({ data: { status: "ok", ...(release ? { release } : {}), ...(identity ? { runtimeIdentity: identity } : {}) } });
  });
  return router;
}
