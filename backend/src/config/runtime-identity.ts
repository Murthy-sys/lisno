import { createHmac } from "node:crypto";
import { resolveRuntimeFeatures, type LoadedEnvironment } from "./env.js";

/** Opaque equality proof, keyed so public output cannot be used to guess private settings. */
export function runtimeIdentity(environment: LoadedEnvironment): string {
  const configuration = {
    features: resolveRuntimeFeatures(environment),
    database: environment.MONGODB_URI,
    assistantUrl: environment.ASSISTANT_SERVICE_URL?.trim() ?? null,
    assistantToken: environment.ASSISTANT_SERVICE_TOKEN?.trim() ?? null,
    mail: environment.mailDelivery,
    assistantDailyLimit: environment.PROJECT_CHAT_AI_DAILY_TOKEN_LIMIT,
    uploads: environment.UPLOADS_DIR,
    demoExternalEmail: environment.allowDemoAccountExternalEmail,
    deployment: {
      serviceId: "RENDER_SERVICE_ID" in environment ? environment.RENDER_SERVICE_ID ?? null : null,
      publicOrigin: "RENDER_EXTERNAL_URL" in environment ? environment.RENDER_EXTERNAL_URL ?? null : null
    }
  };
  return createHmac("sha256", environment.JWT_SECRET).update(JSON.stringify(configuration)).digest("hex");
}
