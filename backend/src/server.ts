import { createSmtpVendorWorkMailer } from "./services/smtp-vendor-work-mailer.js";
import { createSendGridVendorWorkMailer } from "./services/sendgrid-vendor-work-mailer.js";
import { createSmtpExecutionDigestMailer } from "./services/smtp-execution-digest-mailer.js";
import { createSendGridExecutionDigestMailer } from "./services/sendgrid-execution-digest-mailer.js";
import { createPythonAssistantProvider } from "./services/project-assistant-python.js";
import type { AssistantProvider } from "./services/project-assistant-provider.js";
import { createSmtpChatMentionMailer } from "./services/smtp-chat-mention-mailer.js";
import { createSendGridChatMentionMailer } from "./services/sendgrid-chat-mention-mailer.js";
import "dotenv/config";

import { pathToFileURL } from "node:url";
import type { Server } from "node:http";
import mongoose from "mongoose";

import { createApp } from "./app.js";
import { loadEnvironment } from "./config/env.js";
import type { DevelopmentDemoAuthorization } from "./development/demo-account-authorization.js";
import { initializeApplicationIndexes } from "./models/application-indexes.js";
import { createMongoRepository } from "./repositories/mongo.js";
import { createMongoProjectChatRepository } from "./repositories/project-chat-mongo.js";
import { createProjectChatAttachmentPolicy } from "./domain/project-chat-attachment-policy.js";
import type { AppRepository } from "./repositories/types.js";
import { createSendGridDesignPlanMailer } from "./services/sendgrid-design-plan-mailer.js";
import { createSendGridEstimateMailer } from "./services/sendgrid-estimate-mailer.js";
import { createSendGridInvitationMailer } from "./services/sendgrid-invitation-mailer.js";
import { createSendGridPasswordResetMailer } from "./services/sendgrid-password-reset-mailer.js";
import { createSmtpEstimateMailer } from "./services/smtp-estimate-mailer.js";
import { createSmtpDesignPlanMailer } from "./services/smtp-design-plan-mailer.js";
import { createSmtpInvitationMailer } from "./services/smtp-invitation-mailer.js";
import { createSmtpVendorKpiMailer } from "./services/smtp-vendor-kpi-mailer.js";
import { createSendGridVendorKpiMailer } from "./services/sendgrid-vendor-kpi-mailer.js";
import { createSmtpVendorInductionMailer } from "./services/smtp-vendor-induction-mailer.js";
import { createSendGridVendorInductionMailer } from "./services/sendgrid-vendor-induction-mailer.js";
import { createSmtpProcurementBasketBoqMailer, createSendGridProcurementBasketBoqMailer } from "./services/procurement-basket-boq-mailer.js";
import { createSmtpPasswordResetMailer } from "./services/smtp-password-reset-mailer.js";
import {
  runProcurementReceiptCleanupJobs,
  runProcurementReceiptReconciliationJobs
} from "./services/procurement.service.js";
import { createLocalStorage } from "./storage/local-storage.js";
import type { FileStorage } from "./storage/storage.js";

type ServerApp = {
  startNotificationDelivery?: () => void;
  startDashboardHistory?: () => Promise<void>;
  closeDashboardHistory?: () => Promise<void>;
  startExecutionDelivery?: () => void;
  closeExecutionDelivery?: () => Promise<void>;
  closeProjectChat?: () => Promise<void>;
  cleanupProjectChatAttachments?: () => Promise<unknown>;
  cleanupProcurementVendorPhotos?: () => Promise<unknown>;
  cleanupProcurementVendorCertificates?: () => Promise<unknown>;
  cleanupVendorWorkImages?: () => Promise<unknown>;
  listen(port: number, callback: (error?: Error) => void): Server;
  listen(port: number, host: string, callback: (error?: Error) => void): Server;
};

export interface DatabasePreparationContext {
  readonly mongodbUri: string;
}

export interface ServerDependencies {
  loadEnvironment?: typeof loadEnvironment;
  connect?: (uri: string) => Promise<unknown>;
  disconnect?: () => Promise<unknown>;
  repositoryFactory?: () => AppRepository;
  appFactory?: (dependencies: Parameters<typeof createApp>[0]) => ServerApp;
  bindHost?: string;
  prepareDatabase?: (context: DatabasePreparationContext) => Promise<void>;
  prepareApplicationIndexes?: () => Promise<void>;
  /** @deprecated Use prepareApplicationIndexes for the complete index boundary. */
  prepareIdentityIndexes?: () => Promise<void>;
  developmentDemoAuthorization?: DevelopmentDemoAuthorization;
  writeOutput?: (message: string) => void;
  registerSignalHandlers?: boolean;
  receiptMaintenanceIntervalMs?: number;
  receiptMaintenanceRunner?: (storage: FileStorage) => Promise<void>;
  scheduleReceiptMaintenanceInterval?: (
    callback: () => void,
    intervalMs: number
  ) => unknown;
  clearReceiptMaintenanceInterval?: (handle: unknown) => void;
}

export interface RunningServer {
  stop(): Promise<void>;
}

export async function startServer(
  dependencies: ServerDependencies = {}
): Promise<RunningServer> {
  const env = (dependencies.loadEnvironment ?? loadEnvironment)();
  const connect = dependencies.connect ?? ((uri: string) => mongoose.connect(uri));
  const disconnect = dependencies.disconnect ?? (() => mongoose.disconnect());
  const repositoryFactory = dependencies.repositoryFactory ?? createMongoRepository;
  const appFactory = dependencies.appFactory ?? createApp;
  const prepareApplicationIndexes =
    dependencies.prepareApplicationIndexes ??
    dependencies.prepareIdentityIndexes ??
    initializeApplicationIndexes;

  let connected = false;
  let app: ServerApp | undefined;
  let server: Server | undefined;
  let receiptMaintenance: ReceiptMaintenanceScheduler | undefined;
  try {
    await connect(env.MONGODB_URI);
    connected = true;
    await dependencies.prepareDatabase?.({ mongodbUri: env.MONGODB_URI });
    await prepareApplicationIndexes();
    const mailDelivery = env.mailDelivery;
    const chatMentionMailer = mailDelivery.kind === "smtp"
      ? createSmtpChatMentionMailer(mailDelivery)
      : mailDelivery.kind === "sendgrid_web_api"
        ? createSendGridChatMentionMailer(mailDelivery)
      : {deliveryKind: "disabled" as const};
    const invitationMailer = mailDelivery.kind === "smtp"
      ? createSmtpInvitationMailer(mailDelivery)
      : mailDelivery.kind === "sendgrid_web_api"
        ? createSendGridInvitationMailer(mailDelivery)
      : { deliveryKind: "disabled" as const };
    const vendorWorkMailer = mailDelivery.kind === "smtp"
      ? createSmtpVendorWorkMailer(mailDelivery)
      : mailDelivery.kind === "sendgrid_web_api" ? createSendGridVendorWorkMailer(mailDelivery) : { deliveryKind: "disabled" as const };
    const executionDigestMailer = mailDelivery.kind === "smtp"
      ? createSmtpExecutionDigestMailer(mailDelivery)
      : mailDelivery.kind === "sendgrid_web_api" ? createSendGridExecutionDigestMailer(mailDelivery) : { deliveryKind: "disabled" as const };
    const vendorKpiMailer = mailDelivery.kind === "smtp"
      ? createSmtpVendorKpiMailer(mailDelivery)
      : mailDelivery.kind === "sendgrid_web_api"
        ? createSendGridVendorKpiMailer(mailDelivery)
        : { deliveryKind: "disabled" as const };
    const vendorInductionMailer = mailDelivery.kind === "smtp"
      ? createSmtpVendorInductionMailer(mailDelivery)
      : mailDelivery.kind === "sendgrid_web_api"
        ? createSendGridVendorInductionMailer(mailDelivery)
        : { deliveryKind: "disabled" as const };
    const procurementBasketBoqMailer = mailDelivery.kind === "smtp"
      ? createSmtpProcurementBasketBoqMailer(mailDelivery)
      : mailDelivery.kind === "sendgrid_web_api"
        ? createSendGridProcurementBasketBoqMailer(mailDelivery)
        : { deliveryKind: "disabled" as const };
    const passwordResetMailer = mailDelivery.kind === "smtp"
      ? createSmtpPasswordResetMailer(mailDelivery)
      : mailDelivery.kind === "sendgrid_web_api"
        ? createSendGridPasswordResetMailer(mailDelivery)
      : { deliveryKind: "disabled" as const };
    const estimateMailer = mailDelivery.kind === "smtp"
      ? createSmtpEstimateMailer(mailDelivery)
      : mailDelivery.kind === "sendgrid_web_api"
        ? createSendGridEstimateMailer(mailDelivery)
      : { deliveryKind: "disabled" as const };
    const designPlanMailer = mailDelivery.kind === "smtp"
      ? createSmtpDesignPlanMailer(mailDelivery)
      : mailDelivery.kind === "sendgrid_web_api"
        ? createSendGridDesignPlanMailer(mailDelivery)
      : { deliveryKind: "disabled" as const };
    const clientPortalUrl = mailDelivery.kind !== "disabled"
      ? new URL("/client", mailDelivery.publicFrontendUrl).toString()
      : "http://localhost:5173/client";
    const vendorPortalUrl = mailDelivery.kind !== "disabled"
      ? new URL("/vendor", mailDelivery.publicFrontendUrl).toString()
      : "http://localhost:5173/vendor";
    const storage = createLocalStorage(env.UPLOADS_DIR);
    // Remote availability must not disable built-in replies. Explicit feature
    // flags still control each surface; non-direct requests fail closed.
    let assistantProvider: AssistantProvider | undefined;
    if (env.PROJECT_CHAT_AI_ENABLED === "true" || env.ASK_LISNO_ENABLED === "true") {
      try {
        assistantProvider = createPythonAssistantProvider(env.ASSISTANT_SERVICE_URL && env.ASSISTANT_SERVICE_TOKEN
          ? {url: env.ASSISTANT_SERVICE_URL.trim(), token: env.ASSISTANT_SERVICE_TOKEN.trim()}
          : undefined);
      } catch {
        assistantProvider = createPythonAssistantProvider();
      }
    }
    app = appFactory({
      repository: repositoryFactory(),
      chatRepository: createMongoProjectChatRepository(),
      projectChatAssistant: {
        enabled: env.PROJECT_CHAT_AI_ENABLED === "true" && Boolean(assistantProvider),
        askLisnoEnabled: env.ASK_LISNO_ENABLED === "true" && Boolean(assistantProvider),
        provider: assistantProvider,
        tokensPerDay: env.PROJECT_CHAT_AI_DAILY_TOKEN_LIMIT ?? 1_000_000
      },
      auth: {
        jwtSecret: env.JWT_SECRET,
        jwtExpiresInSeconds: env.JWT_EXPIRES_IN_SECONDS
      },
      corsOrigins: env.CORS_ORIGIN,
      vendorKpiMailer,
      vendorWorkMailer,
      executionDigestMailer,
      enableVendorAccessDelivery: env.VENDOR_ACCESS_DELIVERY_ENABLED === undefined ? undefined : env.VENDOR_ACCESS_DELIVERY_ENABLED === "true",
      enableExecutionReminders: env.EXECUTION_REMINDERS_ENABLED === "true",
      enableKeyCollectionReminders: env.KEY_COLLECTION_REMINDERS_ENABLED === "true",
      vendorInductionMailer,
      procurementBasketBoqMailer,
      vendorPortalUrl,
      storage,
      maxUploadBytes: Math.floor(env.MAX_UPLOAD_MB * 1024 * 1024),
      signoffAgreementTemplatePath: env.SIGNOFF_AGREEMENT_TEMPLATE_PATH,
      signoffPaymentMethods: {
        ...(env.CLIENT_SIGNOFF_ONLINE_PAYMENT_URL ? { online: { url: env.CLIENT_SIGNOFF_ONLINE_PAYMENT_URL } } : {}),
        ...(env.CLIENT_SIGNOFF_UPI_INSTRUCTIONS ? { upi: { instructions: env.CLIENT_SIGNOFF_UPI_INSTRUCTIONS } } : {})
      },
      chatAttachmentPolicy: createProjectChatAttachmentPolicy({
        enabled: env.CHAT_ATTACHMENTS_ENABLED === "true",
        maxFileBytes: env.CHAT_ATTACHMENT_MAX_FILE_MB * 1024 * 1024,
        maxMessageBytes: env.CHAT_ATTACHMENT_MAX_MESSAGE_MB * 1024 * 1024,
        maxAttachments: env.CHAT_ATTACHMENT_MAX_COUNT,
        maxConcurrentTransfers: env.CHAT_ATTACHMENT_MAX_TRANSFERS,
        maxStagedAttachments: env.CHAT_ATTACHMENT_MAX_STAGED_COUNT,
        maxStagedBytes: env.CHAT_ATTACHMENT_MAX_STAGED_MB * 1024 * 1024,
        stagedTtlSeconds: env.CHAT_ATTACHMENT_TTL_SECONDS,
        maxRecordingSeconds: env.CHAT_RECORDING_MAX_SECONDS
      }),
      ocrLeaseSeconds: env.OCR_LEASE_SECONDS,
      ocrRetryPolicy: {
        maxAttempts: env.OCR_MAX_ATTEMPTS,
        initialDelayMs: env.OCR_RETRY_INITIAL_SECONDS * 1000,
        maxDelayMs: env.OCR_RETRY_MAX_SECONDS * 1000
      },
      ocrConfidenceFloor: env.OCR_CONFIDENCE_FLOOR,
      ocrWorkerToken: env.OCR_WORKER_TOKEN,
      chatMentionMailer,
      invitationMailer,
      passwordResetMailer,
      allowDemoAccountExternalEmail: env.allowDemoAccountExternalEmail,
      estimateMailer,
      designPlanMailer,
      clientPortalUrl,
      developmentDemoAuthorization: dependencies.developmentDemoAuthorization,
      materialEngineEnabled: env.MATERIAL_CONFIGURATION_WORKSPACE_ISOLATED === undefined
        ? env.NODE_ENV === "development" && /^mongodb:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?\//u.test(env.MONGODB_URI)
        : env.MATERIAL_CONFIGURATION_WORKSPACE_ISOLATED === "true",
      apiDocsEnabled: env.apiDocsEnabled
    });
    server = await listen(app, env.PORT, dependencies.bindHost);
    app.startNotificationDelivery?.();
    app.startExecutionDelivery?.();
    await app.startDashboardHistory?.();
    receiptMaintenance = startReceiptMaintenanceScheduler(
      storage,
      dependencies,
      async () => { await Promise.allSettled([app?.cleanupProjectChatAttachments?.(), app?.cleanupProcurementVendorPhotos?.(), app?.cleanupProcurementVendorCertificates?.(), app?.cleanupVendorWorkImages?.()]); }
    );
    (dependencies.writeOutput ?? ((message) => process.stdout.write(message)))(
      `Backend ready at http://${dependencies.bindHost ?? "localhost"}:${env.PORT}\n`
    );
  } catch (error) {
    if (app?.closeDashboardHistory) await app.closeDashboardHistory();
    await app?.closeExecutionDelivery?.();
    await app?.closeProjectChat?.();
    await receiptMaintenance?.stop();
    if (server) await close(server).catch(() => undefined);
    if (connected) await disconnect();
    throw error;
  }
  if (!server) throw new Error("HTTP server did not start.");
  const runningServer = server;

  let stopping: Promise<void> | undefined;
  const stop = () => {
    stopping ??= (async () => {
      const maintenanceStop = receiptMaintenance?.stop();
      if (app?.closeDashboardHistory) await app.closeDashboardHistory();
      await app?.closeExecutionDelivery?.();
      await app?.closeProjectChat?.();
      await close(runningServer);
      await maintenanceStop;
      await disconnect();
    })();
    return stopping;
  };

  if (dependencies.registerSignalHandlers ?? true) {
    const shutdown = (signal: NodeJS.Signals) => {
      void stop().then(
        () => process.exit(0),
        (error: unknown) => {
          process.stderr.write(`Failed to shut down after ${signal}: ${String(error)}\n`);
          process.exit(1);
        }
      );
    };
    process.once("SIGINT", () => shutdown("SIGINT"));
    process.once("SIGTERM", () => shutdown("SIGTERM"));
  }

  return { stop };
}

interface ReceiptMaintenanceScheduler {
  stop(): Promise<void>;
}

function startReceiptMaintenanceScheduler(
  storage: FileStorage,
  dependencies: ServerDependencies,
  cleanupChat: () => Promise<void>
): ReceiptMaintenanceScheduler {
  const intervalMs = dependencies.receiptMaintenanceIntervalMs ?? 60_000;
  if (!Number.isSafeInteger(intervalMs) || intervalMs < 1) {
    throw new Error("Receipt maintenance interval must be a positive integer.");
  }
  const runner = dependencies.receiptMaintenanceRunner ?? (async (fileStorage) => {
    await runProcurementReceiptReconciliationJobs({ storage: fileStorage });
    await runProcurementReceiptCleanupJobs({ storage: fileStorage });
  });
  const schedule = dependencies.scheduleReceiptMaintenanceInterval ??
    ((callback: () => void, delayMs: number) => setInterval(callback, delayMs));
  const clear = dependencies.clearReceiptMaintenanceInterval ??
    ((handle: unknown) => clearInterval(handle as NodeJS.Timeout));
  let stopped = false;
  let running: Promise<void> | null = null;
  const tick = () => {
    if (stopped || running) return;
    running = Promise.allSettled([Promise.resolve().then(() => runner(storage)), Promise.resolve().then(cleanupChat)])
      .then(() => undefined)
      .catch(() => undefined)
      .finally(() => {
        running = null;
      });
  };
  const handle = schedule(tick, intervalMs);
  if (
    typeof handle === "object" &&
    handle !== null &&
    "unref" in handle &&
    typeof handle.unref === "function"
  ) {
    handle.unref();
  }
  return {
    async stop() {
      if (!stopped) {
        stopped = true;
        clear(handle);
      }
      await running;
    }
  };
}

function listen(app: ServerApp, port: number, host?: string): Promise<Server> {
  return new Promise((resolve, reject) => {
    let server: Server | undefined;
    const onListening = (error?: Error) => {
      if (error) {
        reject(error);
        return;
      }
      if (!server) {
        queueMicrotask(onListening);
        return;
      }
      server.off("error", reject);
      resolve(server);
    };
    server =
      host === undefined
        ? app.listen(port, onListening)
        : app.listen(port, host, onListening);
    server.once("error", reject);
  });
}

function close(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}

const entrypoint = process.argv[1] ? pathToFileURL(process.argv[1]).href : "";
if (import.meta.url === entrypoint) {
  startServer().then(
    () => undefined,
    (error: unknown) => {
      const message = error instanceof Error ? error.stack ?? error.message : String(error);
      process.stderr.write(`${message}\n`);
      process.exitCode = 1;
    }
  );
}
