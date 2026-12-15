import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { pathToFileURL } from "node:url";
import { mongo } from "mongoose";
import { loadEnvironment, resolveRuntimeFeatures, type LoadedEnvironment, type RuntimeFeatures } from "../config/env.js";
import { readReleaseMetadata } from "../config/release.js";
import { runtimeIdentity } from "../config/runtime-identity.js";
import { assistantServiceEndpoint } from "../services/project-assistant-python.js";

export interface PendingWorkCounts {
  executionDeliveriesDue: number;
  authorizedVendorIntentsDue: number;
  assistantRunsDue: number;
  overdueExecutionObligations: number;
  eligibleReportingCursors: number;
  executionAssignmentsToScan: number;
  keyCollectionAppointmentCandidates: number;
}
export interface ReadinessProbes {
  assistant(environment: LoadedEnvironment): Promise<boolean>;
  database(environment: LoadedEnvironment, at: Date): Promise<PendingWorkCounts>;
  releaseId(): string | null;
  now(): Date;
}
export interface ProductionReadiness {
  schemaVersion: 1;
  releaseId: string | null;
  checkedAt: string;
  runtimeIdentity: string;
  deployment: { serviceId: string | null; publicOrigin: string | null };
  features: RuntimeFeatures;
  dependencies: { assistant: boolean; database: boolean; mailConfigured: boolean };
  pending: PendingWorkCounts | null;
  pendingEstimate: "candidates_not_delivery_forecast";
  ready: boolean;
  failures: string[];
}

/** Private, bounded GET. Never follows redirects or uses environment proxies. */
export async function probeAssistantReadiness(environment: LoadedEnvironment): Promise<boolean> {
  const token = environment.ASSISTANT_SERVICE_TOKEN;
  if (!environment.ASSISTANT_SERVICE_URL || !token || !/^[\x21-\x7e]{32,512}$/u.test(token)) return false;
  let url: URL;
  try { url = new URL("/health/ready", assistantServiceEndpoint(environment.ASSISTANT_SERVICE_URL)); }
  catch { return false; }
  return new Promise(resolve => {
    let settled = false;
    const done = (ready: boolean) => { if (settled) return; settled = true; clearTimeout(timer); request.destroy(); resolve(ready); };
    const request = (url.protocol === "https:" ? httpsRequest : httpRequest)(url, {
      method: "GET", agent: false, maxHeaderSize: 8192,
      headers: { Authorization: `Bearer ${token}`, "accept-encoding": "identity" }
    }, response => {
      if (response.statusCode !== 200) { done(false); return; }
      let body = "";
      response.on("data", chunk => { body += String(chunk); if (Buffer.byteLength(body) > 1024) done(false); });
      response.on("error", () => done(false));
      response.on("end", () => {
        try { const value = JSON.parse(body); done(value.status === "ready" && value.mode === "rules" && value.protocolVersion === 1); }
        catch { done(false); }
      });
    });
    const timer = setTimeout(() => done(false), 2000);
    request.on("error", () => done(false));
    request.end();
  });
}

/** Raw driver avoids model initialization, index creation, scheduler startup and all writes. */
export async function probeDatabaseReadiness(environment: LoadedEnvironment, at: Date): Promise<PendingWorkCounts> {
  const client = new mongo.MongoClient(environment.MONGODB_URI, {
    serverSelectionTimeoutMS: 5000, connectTimeoutMS: 5000, socketTimeoutMS: 5000,
    maxPoolSize: 1, retryWrites: false, appName: "lisno-readonly-release-preflight"
  });
  try {
    await client.connect();
    const db = client.db();
    await db.command({ ping: 1 });
    const hello = await db.command({ hello: 1 });
    if (!hello.setName && hello.msg !== "isdbgrid") throw new Error("TRANSACTION_CAPABILITY_REQUIRED");
    const count = (collection: string, filter: mongo.Document) => db.collection(collection).countDocuments(filter, { maxTimeMS: 5000 });
    // Candidate counts deliberately overestimate actual processing: existing scheduler
    // authorization, suppression, leases and seven-day catch-up rules still apply.
    const values = await Promise.all([
      count("executionNotifications", { $or: [{ deliveryStatus: { $in: ["pending", "unavailable"] }, nextAttemptAt: { $lte: at } }, { deliveryStatus: "sending", leaseExpiresAt: { $lte: at } }], attempts: { $lt: 4 } }),
      count("vendorAccessIntents", { state: { $in: ["queued", "failed"] }, dispatchAuthorizedAt: { $ne: null }, nextAttemptAt: { $lte: at } }),
      count("projectchatassistantruns", { $or: [{ status: { $in: ["waiting_for_human", "ready"] }, eligibleAt: { $lte: at.toISOString() } }, { status: "leased", leaseUntil: { $lte: at.toISOString() } }] }),
      count("executionDailyObligations", { outcome: "pending", dueAt: { $lte: at } }),
      count("executionReportingCursors", { eligible: true }),
      count("vendorExecutionStates", {}),
      count("designworkflowstates", { "stages.key_collection.appointment": { $exists: true, $ne: null }, "stages.key_collection.receivedAt": null, "stages.key_collection.completedAt": null })
    ]);
    return { executionDeliveriesDue: values[0]!, authorizedVendorIntentsDue: values[1]!, assistantRunsDue: values[2]!,
      overdueExecutionObligations: values[3]!, eligibleReportingCursors: values[4]!, executionAssignmentsToScan: values[5]!, keyCollectionAppointmentCandidates: values[6]! };
  } finally { await client.close(); }
}

/** Only validated, host-provided identity is printed; no environment dump. */
export function renderDeploymentIdentity(environment: Pick<LoadedEnvironment, "RENDER_SERVICE_ID" | "RENDER_EXTERNAL_URL">) {
  const serviceId = typeof environment.RENDER_SERVICE_ID === "string" && /^srv-[a-z0-9]+$/u.test(environment.RENDER_SERVICE_ID)
    ? environment.RENDER_SERVICE_ID : null;
  let publicOrigin: string | null = null;
  const value = environment.RENDER_EXTERNAL_URL;
  if (typeof value === "string" && value === value.trim()) {
    try {
      const url = new URL(value);
      if (url.protocol === "https:" && !url.username && !url.password && url.pathname === "/" && !url.search && !url.hash) publicOrigin = url.origin;
    } catch { /* Invalid host metadata is never returned. */ }
  }
  return { serviceId, publicOrigin };
}

export async function checkProductionReadiness(environment: LoadedEnvironment, probes: ReadinessProbes = {
  assistant: probeAssistantReadiness, database: probeDatabaseReadiness,
  releaseId: () => readReleaseMetadata()?.releaseId ?? null, now: () => new Date()
}): Promise<ProductionReadiness> {
  const at = probes.now();
  const features = resolveRuntimeFeatures(environment);
  const failures = Object.entries(features).filter(([, enabled]) => !enabled).map(([name]) => `FEATURE_PAUSED:${name}`);
  let releaseId: string | null = null;
  try { const value = probes.releaseId(); if (value && /^[a-f0-9]{64}$/u.test(value)) releaseId = value; } catch { /* Safe failure code below. */ }
  if (!releaseId) failures.push("RELEASE_ID_UNAVAILABLE");
  const [assistant, database] = await Promise.allSettled([probes.assistant(environment), probes.database(environment, at)]);
  const assistantReady = assistant.status === "fulfilled" && assistant.value === true;
  const databaseReady = database.status === "fulfilled";
  const mailConfigured = environment.mailDelivery.kind !== "disabled";
  if (!assistantReady) failures.push("ASSISTANT_NOT_READY");
  if (!databaseReady) failures.push("DATABASE_OR_PENDING_SCAN_UNAVAILABLE");
  if (!mailConfigured) failures.push("MAIL_NOT_CONFIGURED");
  return { schemaVersion: 1, releaseId, checkedAt: at.toISOString(), runtimeIdentity: runtimeIdentity(environment),
    deployment: renderDeploymentIdentity(environment), features,
    dependencies: { assistant: assistantReady, database: databaseReady, mailConfigured },
    pending: database.status === "fulfilled" ? database.value : null,
    pendingEstimate: "candidates_not_delivery_forecast", ready: failures.length === 0, failures };
}

export async function runProductionReadiness(environment: Record<string, string | undefined> = process.env): Promise<ProductionReadiness | { schemaVersion: 1; ready: false; failures: string[] }> {
  try { return await checkProductionReadiness(loadEnvironment(environment)); }
  catch { return { schemaVersion: 1, ready: false, failures: ["INVALID_RUNTIME_CONFIGURATION"] }; }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // Environment is supplied by the deployment; do not read arbitrary local .env files.
  const result = await runProductionReadiness();
  process.stdout.write(`${JSON.stringify(result)}\n`);
  process.exitCode = result.ready ? 0 : 1;
}
