import { SalesSurveyInvitationModel } from "../src/models/SalesSurveyInvitation.js";
import { EstimateItemReviewModel } from "../src/models/EstimateItemReview.js";
import { EstimateBriefModel } from "../src/models/EstimateBrief.js";
import { EstimateClaudeJobModel } from "../src/models/EstimateClaudeJob.js";
import { ProcurementRequestFinancialReviewModel } from "../src/models/ProcurementRequestFinancialReview.js";
import { ProcurementMilestonePaymentRequestModel, ProcurementMilestonePaymentRequestRevisionModel, ProcurementMilestonePaymentRequestDecisionModel, ProcurementMilestonePaymentActivationModel, ProcurementMilestonePaymentRequestSubmissionModel } from "../src/models/ProcurementMilestonePaymentRequest.js";
import { VendorExecutionReportReviewModel } from "../src/models/VendorExecutionReportReview.js";
import { VendorOnboardingRequestModel } from "../src/models/VendorOnboardingRequest.js";
import { AiEstimatorKnowledgeMaterialSpecificationModel } from "../src/models/AiEstimatorKnowledgeMaterialSpecification.js";
import { AiEstimatorKnowledgeSpecificationMasterModel } from "../src/models/AiEstimatorKnowledgeSpecificationMaster.js";
import { AiEstimatorKnowledgeMaterialOptionModel } from "../src/models/AiEstimatorKnowledgeMaterialOption.js";
import { AiEstimatorKnowledgeMaterialNameModel } from "../src/models/AiEstimatorKnowledgeMaterialName.js";
import { MaterialConfigurationAttachmentModel } from "../src/models/MaterialConfigurationAttachment.js";
import { MaterialWorkbookImportModel } from "../src/models/MaterialWorkbookImport.js";
import { MaterialVendorPriceModel } from "../src/models/MaterialVendorPrice.js";
import { ProjectClientInvitationModel, ProjectInitiationReceiptModel } from "../src/models/ProjectClientInvitation.js";
import { EstimateRequirementModel } from "../src/models/EstimateRequirement.js";
import { EstimatePreparationSnapshotModel } from "../src/models/EstimatePreparationSnapshot.js";
import { ProjectFinanceBaselineRevisionModel } from "../src/models/ProjectFinanceBaselineRevision.js";
import { VendorBasketProposalModel } from "../src/models/VendorBasketProposal.js";
import { VendorBasketProposalResourceModel } from "../src/models/VendorBasketProposalResource.js";
import { VendorBasketRequestNotificationModel } from "../src/models/VendorBasketRequestNotification.js";
import { ProcurementVendorInvitationIntentModel } from "../src/models/ProcurementVendorInvitationIntent.js";
import { projectAssistantModels } from "../src/models/ProjectChatAssistant.js";
import { executionDeliveryModels } from "../src/services/vendor-execution-delivery.service.js";
import { VendorAccessIntentModel } from "../src/models/VendorAccessIntent.js";
import { VendorExecutionStateModel } from "../src/models/VendorExecutionState.js";
import { VendorExecutionEventModel } from "../src/models/VendorExecutionEvent.js";
import { VendorExecutionReviewModel } from "../src/models/VendorExecutionReview.js";
import { ExecutionChangeEventModel } from "../src/models/ExecutionChangeEvent.js";
import { ProcurementVendorCertificateUploadModel, ProcurementVendorCertificateCleanupModel } from "../src/models/ProcurementVendorCertificateUpload.js";
import { ProcurementVendorSaveCommandModel } from "../src/models/ProcurementVendorSaveCommand.js";
import { ProcurementVendorCityModel } from "../src/models/ProcurementVendorCity.js";
import { ProcurementBasketSourceReconciliationModel, ProcurementBasketEnquiryModel, ProcurementBasketBoqRevisionModel, ProcurementBasketInvitationModel,
  ProcurementBasketWhatsAppAccessModel, ProcurementBasketInvitationBatchModel, ProcurementBasketBidModel, ProcurementBasketCounterofferModel, ProcurementBasketAwardModel,
  ProcurementBasketAwardRevisionModel, ProcurementBasketAwardApprovalModel } from "../src/models/ProcurementBasketTender.js";
import { ProcurementBasketInvoiceAssessmentModel,
  ProcurementBasketInvoiceAssessmentRevisionModel } from "../src/models/ProcurementBasketInvoiceAssessment.js";
import { ProcurementBasketBaseRateModel, ProcurementBasketBaseRateReceiptModel } from "../src/models/ProcurementBasketBaseRate.js";
import { ProjectProcurementItemModel } from "../src/models/ProjectProcurementItem.js";
import { ChatNotificationModel } from "../src/models/ChatNotification.js";
import { ProjectChatMessageModel, ProjectChatEventModel, ProjectChatStateModel, ProjectChatReadStateModel, ProjectChatParticipantAssignmentModel, ProjectChatOperationModel, ProjectChatIssueHistoryModel } from "../src/models/ProjectChat.js";
import { ProjectChatAttachmentModel } from "../src/models/ProjectChatAttachment.js";
import { VendorKpiAssessmentModel } from "../src/models/VendorKpiAssessment.js";
import { VendorKpiRequestModel } from "../src/models/VendorKpiRequest.js";
import { VendorInductionDraftModel, VendorInductionQuestionnaireModel, VendorInductionRequestModel,
  VendorInductionSubmissionModel, VendorInductionReviewModel } from "../src/models/VendorInduction.js";
import { EventEmitter } from "node:events";

import { afterEach, describe, expect, it, vi } from "vitest";

const createSmtpChatMentionMailer = vi.hoisted(() => vi.fn());
const createSendGridChatMentionMailer = vi.hoisted(() => vi.fn());
const createMongoRepository = vi.hoisted(() => vi.fn());
const createSendGridDesignPlanMailer = vi.hoisted(() => vi.fn());
const createSendGridEstimateMailer = vi.hoisted(() => vi.fn());
const createSendGridInvitationMailer = vi.hoisted(() => vi.fn());
const createSendGridPasswordResetMailer = vi.hoisted(() => vi.fn());
const createSmtpDesignPlanMailer = vi.hoisted(() => vi.fn());
const createSmtpInvitationMailer = vi.hoisted(() => vi.fn());
const createSmtpEstimateMailer = vi.hoisted(() => vi.fn());
const createSmtpPasswordResetMailer = vi.hoisted(() => vi.fn());
const prepareEstimateClientReviewIndexes = vi.hoisted(() => vi.fn());

vi.mock("../src/services/smtp-chat-mention-mailer.js", () => ({createSmtpChatMentionMailer}));
vi.mock("../src/services/sendgrid-chat-mention-mailer.js", () => ({createSendGridChatMentionMailer}));
vi.mock("../src/repositories/mongo.js", () => ({ createMongoRepository }));
vi.mock("../src/services/sendgrid-design-plan-mailer.js", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/services/sendgrid-design-plan-mailer.js")>(),
  createSendGridDesignPlanMailer
}));
vi.mock("../src/services/sendgrid-estimate-mailer.js", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/services/sendgrid-estimate-mailer.js")>(),
  createSendGridEstimateMailer
}));
vi.mock("../src/services/sendgrid-invitation-mailer.js", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/services/sendgrid-invitation-mailer.js")>(),
  createSendGridInvitationMailer
}));
vi.mock("../src/services/sendgrid-password-reset-mailer.js", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/services/sendgrid-password-reset-mailer.js")>(),
  createSendGridPasswordResetMailer
}));
vi.mock("../src/services/smtp-design-plan-mailer.js", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/services/smtp-design-plan-mailer.js")>(),
  createSmtpDesignPlanMailer
}));
vi.mock("../src/services/smtp-invitation-mailer.js", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/services/smtp-invitation-mailer.js")>(),
  createSmtpInvitationMailer
}));
vi.mock("../src/services/smtp-estimate-mailer.js", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/services/smtp-estimate-mailer.js")>(),
  createSmtpEstimateMailer
}));
vi.mock("../src/services/smtp-password-reset-mailer.js", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/services/smtp-password-reset-mailer.js")>(),
  createSmtpPasswordResetMailer
}));
vi.mock("../src/models/EstimateClientReviewRound.js", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/models/EstimateClientReviewRound.js")>(),
  prepareEstimateClientReviewIndexes
}));

import { startServer, type ServerDependencies } from "../src/server.js";
import { loadEnvironment } from "../src/config/env.js";
import * as pythonProvider from "../src/services/project-assistant-python.js";
import { UserModel } from "../src/models/User.js";
import { UserInvitationModel } from "../src/models/UserInvitation.js";
import { PasswordResetRequestModel } from "../src/models/PasswordResetRequest.js";
import { DesignPlanReviewRoundModel } from "../src/models/DesignPlanReviewRound.js";
import { DesignPlanResponseProofModel } from "../src/models/DesignPlanResponseProof.js";
import { ProjectWorkflowTaskModel } from "../src/models/ProjectWorkflowTask.js";
import { DailyCriticalTaskReceiptModel } from "../src/models/DailyCriticalTaskReceipt.js";
import { DailyCriticalScheduleStateModel } from "../src/models/DailyCriticalScheduleState.js";
import { ProjectFinanceBucketModel } from "../src/models/ProjectFinanceBucket.js";
import { FinanceLedgerEntryModel } from "../src/models/FinanceLedgerEntry.js";
import { FinanceEntryDocumentModel } from "../src/models/FinanceEntryDocument.js";
import { ProcurementReceiptCleanupJobModel } from "../src/models/ProcurementReceiptCleanupJob.js";
import { ProcurementReceiptReconciliationJobModel } from "../src/models/ProcurementReceiptReconciliationJob.js";
import { AiEstimatorKnowledgeSubBasketModel } from "../src/models/AiEstimatorKnowledgeSubBasket.js";
import { AiEstimatorKnowledgeMarginOperationModel } from "../src/models/AiEstimatorKnowledgeMarginOperation.js";
import { AiEstimatorKnowledgeBasketModel } from "../src/models/AiEstimatorKnowledgeBasket.js";
import { VendorBasketRequestModel } from "../src/models/VendorBasketRequest.js";
import { AiEstimatorKnowledgeMainLineModel } from "../src/models/AiEstimatorKnowledgeMainLine.js";
import { AiEstimatorKnowledgeModeModel } from "../src/models/AiEstimatorKnowledgeMode.js";
import { AiEstimatorKnowledgePriceVersionModel } from "../src/models/AiEstimatorKnowledgePriceVersion.js";
import { AiEstimatorKnowledgePriorityModel } from "../src/models/AiEstimatorKnowledgePriority.js";
import { AiEstimatorKnowledgeQualityControlOptionModel } from "../src/models/AiEstimatorKnowledgeQualityControlOption.js";
import { AiEstimatorKnowledgeRevisionModel } from "../src/models/AiEstimatorKnowledgeRevision.js";
import { AiEstimatorKnowledgeSectionModel } from "../src/models/AiEstimatorKnowledgeSection.js";
import { AiEstimatorKnowledgeSurfaceModel } from "../src/models/AiEstimatorKnowledgeSurface.js";
import { AiEstimatorKnowledgeTaxRuleModel } from "../src/models/AiEstimatorKnowledgeTaxRule.js";
import { AiEstimatorKnowledgeTaxVersionModel } from "../src/models/AiEstimatorKnowledgeTaxVersion.js";
import { AiEstimatorKnowledgeUomModel } from "../src/models/AiEstimatorKnowledgeUom.js";
import { AiEstimatorKnowledgeVendorModel } from "../src/models/AiEstimatorKnowledgeVendor.js";
import type { AppRepository } from "../src/repositories/types.js";
import { MailDeliveryError } from "../src/services/smtp-transport.js";

const env = {
  PORT: 3010,
  MONGODB_URI: "mongodb://mongo.example:27017/lisno?replicaSet=rs0",
  JWT_SECRET: "server-runtime-secret-with-at-least-32-characters",
  JWT_EXPIRES_IN_SECONDS: 86_400,
  CORS_ORIGIN: ["http://localhost:5173"],
  UPLOADS_DIR: "uploads",
  MAX_UPLOAD_MB: 25,
  CHAT_ATTACHMENTS_ENABLED: "true" as const,
  ASK_LISNO_ENABLED: "true" as const,
  PROJECT_CHAT_AI_ENABLED: "true" as const,
  EXECUTION_REMINDERS_ENABLED: "true" as const,
  KEY_COLLECTION_REMINDERS_ENABLED: "true" as const,
  VENDOR_ACCESS_DELIVERY_ENABLED: "true" as const,
  CHAT_ATTACHMENT_MAX_FILE_MB: 50,
  CHAT_ATTACHMENT_MAX_MESSAGE_MB: 100,
  CHAT_ATTACHMENT_MAX_COUNT: 10,
  CHAT_ATTACHMENT_MAX_TRANSFERS: 2,
  CHAT_ATTACHMENT_MAX_STAGED_COUNT: 20,
  CHAT_ATTACHMENT_MAX_STAGED_MB: 200,
  CHAT_ATTACHMENT_TTL_SECONDS: 86_400,
  CHAT_RECORDING_MAX_SECONDS: 300,
  OCR_LEASE_SECONDS: 300,
  OCR_MAX_ATTEMPTS: 5,
  OCR_RETRY_INITIAL_SECONDS: 30,
  OCR_RETRY_MAX_SECONDS: 900,
  OCR_CONFIDENCE_FLOOR: 0.2,
  OCR_WORKER_TOKEN: "server-worker-token-with-at-least-32-characters",
  mailDelivery: { kind: "disabled" as const }
};

afterEach(() => {
  createSmtpChatMentionMailer.mockReset();
  createSendGridChatMentionMailer.mockReset();
  createMongoRepository.mockReset();
  createSendGridDesignPlanMailer.mockReset();
  createSendGridEstimateMailer.mockReset();
  createSendGridInvitationMailer.mockReset();
  createSendGridPasswordResetMailer.mockReset();
  createSmtpDesignPlanMailer.mockReset();
  createSmtpInvitationMailer.mockReset();
  createSmtpEstimateMailer.mockReset();
  createSmtpPasswordResetMailer.mockReset();
  prepareEstimateClientReviewIndexes.mockReset();
  vi.restoreAllMocks();
});

function fakeServer(onClose?: () => void) {
  const server = new EventEmitter() as EventEmitter & {
    close: (callback: (error?: Error) => void) => void;
  };
  server.close = (callback) => {
    onClose?.();
    callback();
  };
  return server;
}

describe("production server bootstrap", () => {
  it.each(["development", "production"].flatMap(nodeEnv =>
    ["mongodb://127.0.0.1:27017/lisno", "mongodb://mongo.example:27017/lisno"].flatMap(mongoUri =>
      [undefined, "true", "false"].map(legacyFlag => ({ nodeEnv, mongoUri, legacyFlag }))
    )
  ))("enables material configuration in $nodeEnv with $mongoUri and legacy flag $legacyFlag", async ({ nodeEnv, mongoUri, legacyFlag }) => {
    const appFactory = vi.fn<NonNullable<ServerDependencies["appFactory"]>>(() => ({
      listen: vi.fn((_port: number, callback: () => void) => { callback(); return fakeServer(); })
    }));
    const configuration = loadEnvironment({
      NODE_ENV: nodeEnv, MONGODB_URI: mongoUri,
      JWT_SECRET: env.JWT_SECRET, OCR_WORKER_TOKEN: env.OCR_WORKER_TOKEN,
      CORS_ORIGIN: "https://lisno.example",
      MATERIAL_CONFIGURATION_WORKSPACE_ISOLATED: legacyFlag
    });
    expect(configuration).not.toHaveProperty("MATERIAL_CONFIGURATION_WORKSPACE_ISOLATED");
    const runtime = await startServer({
      loadEnvironment: () => configuration,
      connect: async () => undefined, disconnect: async () => undefined,
      prepareApplicationIndexes: async () => undefined,
      repositoryFactory: () => ({} as AppRepository), appFactory,
      writeOutput: () => undefined, registerSignalHandlers: false
    });
    try {
      expect(appFactory.mock.calls[0]?.[0].runtimeIdentity).toMatch(/^[a-f0-9]{64}$/u);
      expect(appFactory.mock.calls[0]?.[0]).toMatchObject({ materialEngineEnabled: true,
        enableExecutionReminders: true, enableKeyCollectionReminders: true, enableVendorAccessDelivery: true,
        projectChatAssistant: { enabled: true, askLisnoEnabled: true }, chatAttachmentPolicy: { enabled: true } });
    } finally { await runtime.stop(); }
  });

  it.each([
    {name: "missing service", flag: "true", privateFlag: "true", url: undefined, token: undefined, enabled: true, privateEnabled: true, directOnly: true},
    {name: "short token", flag: "true", privateFlag: "true", url: "http://127.0.0.1:8090", token: "short", enabled: true, privateEnabled: true, directOnly: true},
    {name: "public destination", flag: "true", privateFlag: "true", url: "https://example.com", token: "s".repeat(40), enabled: true, privateEnabled: true, directOnly: true},
    {name: "unencrypted private network", flag: "true", privateFlag: "true", url: "http://10.1.2.3:8090", token: "s".repeat(40), enabled: true, privateEnabled: true, directOnly: true},
    {name: "both disabled", flag: "false", privateFlag: "false", url: "http://127.0.0.1:8090", token: "s".repeat(40), enabled: false, privateEnabled: false},
    {name: "shared only", flag: "true", privateFlag: "false", url: "http://127.0.0.1:8090", token: "s".repeat(40), enabled: true, privateEnabled: false},
    {name: "private only", flag: "false", privateFlag: "true", url: "https://10.1.2.3:8090", token: "s".repeat(40), enabled: false, privateEnabled: true},
    {name: "both enabled", flag: "true", privateFlag: "true", url: "http://127.0.0.1:8090", token: "s".repeat(40), enabled: true, privateEnabled: true}
  ])("isolates private Python service configuration from human chat: $name", async ({flag, privateFlag, url, token, enabled, privateEnabled, directOnly}) => {
    const network = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("No live provider calls in startup tests"));
    const providerFactory = vi.spyOn(pythonProvider, "createPythonAssistantProvider");
    const writeOutput = vi.fn();
    const appFactory = vi.fn<NonNullable<ServerDependencies["appFactory"]>>(() => ({
      listen: vi.fn((_port: number, callback: () => void) => {callback(); return fakeServer();})
    }));
    const runtime = await startServer({loadEnvironment: () => loadEnvironment({
      JWT_SECRET: env.JWT_SECRET, OCR_WORKER_TOKEN: env.OCR_WORKER_TOKEN,
      PROJECT_CHAT_AI_ENABLED: flag, ASK_LISNO_ENABLED: privateFlag, ASSISTANT_SERVICE_URL: url, ASSISTANT_SERVICE_TOKEN: token,
      GEMINI_API_KEY: "synthetic-obsolete-cloud-key", GEMINI_PROJECT_CHAT_MODEL: "obsolete-cloud-model", PROJECT_CHAT_AI_DAILY_TOKEN_LIMIT: "43210"
    }), connect: async () => undefined, disconnect: async () => undefined, prepareApplicationIndexes: async () => undefined,
      repositoryFactory: () => ({} as AppRepository), appFactory, writeOutput, registerSignalHandlers: false});
    try {
      const configuration = appFactory.mock.calls[0]![0]!.projectChatAssistant;
      expect(configuration).toMatchObject({enabled, askLisnoEnabled: privateEnabled, tokensPerDay: 43210});
      expect(Boolean(configuration?.provider)).toBe(enabled || privateEnabled);
      if (directOnly) expect(providerFactory.mock.calls.at(-1)?.[0]).toBeUndefined();
      else if (enabled || privateEnabled) expect(providerFactory).toHaveBeenCalledExactlyOnceWith({url, token});
      else expect(providerFactory).not.toHaveBeenCalled();
      const exposed = JSON.stringify({dependencies: appFactory.mock.calls[0]![0], output: writeOutput.mock.calls});
      for (const secret of [token, "synthetic-obsolete-cloud-key"].filter((value): value is string => Boolean(value))) expect(exposed).not.toContain(secret);
      expect(exposed).not.toContain("obsolete-cloud-model");
      expect(network).not.toHaveBeenCalled();
    } finally { await runtime.stop(); }
  });
  it.each(["true", "false"])("starts delivery and drains chat before disconnecting with shared assistant flag %s", async flag => {
    const events: string[] = [];
    let releaseChat: (() => void) | undefined;
    const network = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("No live provider calls in startup tests"));
    const runtime = await startServer({
      loadEnvironment: () => loadEnvironment({
        JWT_SECRET: env.JWT_SECRET, OCR_WORKER_TOKEN: env.OCR_WORKER_TOKEN,
        PROJECT_CHAT_AI_ENABLED: flag, ASSISTANT_SERVICE_URL: "http://127.0.0.1:8090", ASSISTANT_SERVICE_TOKEN: "s".repeat(40)
      }),
      connect: async () => undefined,
      disconnect: async () => {events.push("disconnect");},
      prepareApplicationIndexes: async () => undefined,
      repositoryFactory: () => ({} as AppRepository),
      appFactory: () => ({
        listen: vi.fn((_port: number, callback: () => void) => {
          events.push("listen"); callback(); return fakeServer(() => {events.push("http-stop");});
        }),
        startNotificationDelivery: () => {events.push("notifications-start");},
        startExecutionDelivery: () => {events.push("execution-start");},
        closeExecutionDelivery: async () => {events.push("execution-stop");},
        closeProjectChat: () => new Promise<void>(resolve => {
          events.push("chat-stop"); releaseChat = resolve;
        })
      }),
      writeOutput: () => undefined,
      registerSignalHandlers: false
    });
    expect(events).toEqual(["listen", "notifications-start", "execution-start"]);
    const stopping = runtime.stop();
    await Promise.resolve();
    expect(events).toEqual(["listen", "notifications-start", "execution-start", "execution-stop", "chat-stop"]);
    releaseChat?.();
    await stopping;
    await runtime.stop();
    expect(events).toEqual(["listen", "notifications-start", "execution-start", "execution-stop", "chat-stop", "http-stop", "disconnect"]);
    expect(network).not.toHaveBeenCalled();
  });
  it.each([undefined, "true", "false"] as const)("passes vendor delivery override %s and starts/stops delivery with the server", async (override) => {
    const events: string[] = [];
    const server = fakeServer(() => { events.push("http-stop"); });
    const appFactory = vi.fn(() => ({
      listen: vi.fn((_port: number, callback: () => void) => { events.push("listen"); callback(); return server; }),
      startExecutionDelivery: () => { events.push("delivery-start"); },
      closeExecutionDelivery: async () => { events.push("delivery-stop"); }
    }));
    const runtime = await startServer({ loadEnvironment: () => ({ ...env, VENDOR_ACCESS_DELIVERY_ENABLED: override ?? "true", KEY_COLLECTION_REMINDERS_ENABLED: override ?? "true" }),
      connect: async () => undefined, disconnect: async () => { events.push("disconnect"); },
      prepareIdentityIndexes: async () => undefined, repositoryFactory: () => ({} as AppRepository), appFactory,
      writeOutput: () => undefined, registerSignalHandlers: false });
    expect(appFactory).toHaveBeenCalledWith(expect.objectContaining({
      enableVendorAccessDelivery: override !== "false", enableExecutionReminders: true,
      enableKeyCollectionReminders: override !== "false"
    }));
    expect(events).toEqual(["listen", "delivery-start"]);
    await runtime.stop();
    expect(events).toEqual(["listen", "delivery-start", "delivery-stop", "http-stop", "disconnect"]);
  });
  it("prepares the connected database before creating the repository, app, or listener", async () => {
    const events: string[] = [];
    const server = fakeServer();
    const repository = {} as AppRepository;
    const authorization = Object.freeze({
      databaseName: "lisno_demo",
      bindHost: "127.0.0.1"
    }) as never;
    const appDependencies: unknown[] = [];
    const app = {
      listen: vi.fn((_port: number, _host: string, callback: () => void) => {
        events.push("listen");
        callback();
        return server;
      })
    };

    const runtime = await startServer({
      loadEnvironment: () => env,
      connect: async () => {
        events.push("connect");
      },
      prepareDatabase: async (context) => {
        events.push("prepare");
        expect(context).toEqual({ mongodbUri: env.MONGODB_URI });
      },
      prepareIdentityIndexes: async () => {
        events.push("indexes");
      },
      repositoryFactory: () => {
        events.push("repository");
        return repository;
      },
      appFactory: (dependencies) => {
        events.push("app");
        appDependencies.push(dependencies);
        return app;
      },
      bindHost: "127.0.0.1",
      developmentDemoAuthorization: authorization,
      writeOutput: () => undefined,
      disconnect: async () => undefined,
      registerSignalHandlers: false
    });

    expect(events).toEqual([
      "connect",
      "prepare",
      "indexes",
      "repository",
      "app",
      "listen"
    ]);
    expect(app.listen).toHaveBeenCalledWith(
      env.PORT,
      "127.0.0.1",
      expect.any(Function)
    );
    expect(appDependencies).toEqual([
      expect.objectContaining({
        auth: {
          jwtSecret: env.JWT_SECRET,
          jwtExpiresInSeconds: env.JWT_EXPIRES_IN_SECONDS
        },
        developmentDemoAuthorization: authorization
      })
    ]);
    await runtime.stop();
  });

  it("keeps the unspecified-host listen overload for default startup", async () => {
    const server = fakeServer();
    const listen = vi.fn((_port: number, callback: () => void) => {
      callback();
      return server;
    });
    const writeOutput = vi.fn();

    const runtime = await startServer({
      loadEnvironment: () => env,
      connect: async () => undefined,
      disconnect: async () => undefined,
      prepareIdentityIndexes: async () => undefined,
      repositoryFactory: () => ({} as AppRepository),
      appFactory: () => ({ listen }),
      writeOutput,
      registerSignalHandlers: false
    });

    expect(listen).toHaveBeenCalledWith(env.PORT, expect.any(Function));
    expect(writeOutput).toHaveBeenCalledWith(
      `Backend ready at http://localhost:${env.PORT}\n`
    );
    await runtime.stop();
  });

  it("reports the explicit development host after listening", async () => {
    const server = fakeServer();
    const writeOutput = vi.fn();

    const runtime = await startServer({
      loadEnvironment: () => env,
      connect: async () => undefined,
      disconnect: async () => undefined,
      prepareIdentityIndexes: async () => undefined,
      repositoryFactory: () => ({} as AppRepository),
      appFactory: () => ({
        listen: vi.fn(
          (_port: number, _host: string, callback: () => void) => {
            callback();
            return server;
          }
        )
      }),
      bindHost: "127.0.0.1",
      writeOutput,
      registerSignalHandlers: false
    });

    expect(writeOutput).toHaveBeenCalledWith(
      `Backend ready at http://127.0.0.1:${env.PORT}\n`
    );
    await runtime.stop();
  });

  it("disconnects exactly once without creating downstream resources when preparation fails", async () => {
    const preparationError = new Error("Demo preparation failed");
    const disconnect = vi.fn(async () => undefined);
    const repositoryFactory = vi.fn();
    const appFactory = vi.fn();
    const writeOutput = vi.fn();

    await expect(
      startServer({
        loadEnvironment: () => env,
        connect: async () => undefined,
        disconnect,
        prepareDatabase: async () => {
          throw preparationError;
        },
        repositoryFactory,
        appFactory,
        writeOutput,
        registerSignalHandlers: false
      })
    ).rejects.toBe(preparationError);

    expect(disconnect).toHaveBeenCalledOnce();
    expect(repositoryFactory).not.toHaveBeenCalled();
    expect(appFactory).not.toHaveBeenCalled();
    expect(writeOutput).not.toHaveBeenCalled();
  });

  it("uses the shipped Mongo repository factory when no test override is supplied", async () => {
    const server = fakeServer();
    const repository = {} as AppRepository;
    const writeOutput = vi.fn();
    createMongoRepository.mockReturnValue(repository);
    const appFactory = vi.fn(() => ({
      listen: vi.fn((_port: number, callback: () => void) => {
        callback();
        return server;
      })
    }));

    const runtime = await startServer({
      loadEnvironment: () => env,
      connect: async () => undefined,
      disconnect: async () => undefined,
      prepareIdentityIndexes: async () => undefined,
      appFactory,
      writeOutput,
      registerSignalHandlers: false
    });

    expect(createMongoRepository).toHaveBeenCalledOnce();
    expect(writeOutput).toHaveBeenCalledOnce();
    expect(appFactory).toHaveBeenCalledWith(
      expect.objectContaining({ repository })
    );
    await runtime.stop();
  });

  it("connects with MONGODB_URI and injects the Mongo repository instead of an in-memory fallback", async () => {
    const shutdownOrder: string[] = [];
    const server = fakeServer(() => shutdownOrder.push("http"));
    const repository = {} as AppRepository;
    const connect = vi.fn(async () => undefined);
    const disconnect = vi.fn(async () => {
      shutdownOrder.push("mongo");
    });
    const writeOutput = vi.fn();
    const repositoryFactory = vi.fn(() => repository);
    const startDashboardHistory = vi.fn(async () => undefined);
    const appFactory = vi.fn(() => ({
      startDashboardHistory,
      closeDashboardHistory: async () => { shutdownOrder.push("history"); },
      closeProjectChat: async () => { shutdownOrder.push("chat"); },
      listen: vi.fn((_port: number, callback: () => void) => {
        callback();
        return server;
      })
    }));

    const runtime = await startServer({
      loadEnvironment: () => env,
      connect,
      disconnect,
      prepareIdentityIndexes: async () => undefined,
      repositoryFactory,
      appFactory,
      writeOutput,
      registerSignalHandlers: false
    });

    expect(connect).toHaveBeenCalledWith(env.MONGODB_URI);
    expect(repositoryFactory).toHaveBeenCalledOnce();
    expect(appFactory).toHaveBeenCalledWith(
      expect.objectContaining({ repository, corsOrigins: env.CORS_ORIGIN })
    );
    expect(writeOutput).toHaveBeenCalledOnce();
    expect(writeOutput).toHaveBeenCalledWith(
      `Backend ready at http://localhost:${env.PORT}\n`
    );
    expect(startDashboardHistory).toHaveBeenCalledOnce();
    await runtime.stop();
    expect(disconnect).toHaveBeenCalledOnce();
    expect(shutdownOrder).toEqual(["history", "chat", "http", "mongo"]);
  });

  it("fails before listening when Mongo cannot connect", async () => {
    const appFactory = vi.fn();
    const disconnect = vi.fn(async () => undefined);
    const prepareDatabase = vi.fn();
    const connect = vi.fn(async () => {
      throw new Error("Mongo unavailable");
    });

    await expect(
      startServer({
        loadEnvironment: () => env,
        connect,
        disconnect,
        prepareDatabase,
        appFactory,
        registerSignalHandlers: false
      })
    ).rejects.toThrow("Mongo unavailable");
    expect(disconnect).not.toHaveBeenCalled();
    expect(prepareDatabase).not.toHaveBeenCalled();
    expect(appFactory).not.toHaveBeenCalled();
  });

  it("rejects and disconnects when Express reports a listen error", async () => {
    const listenError = Object.assign(new Error("address already in use"), {
      code: "EADDRINUSE"
    });
    const server = fakeServer();
    const disconnect = vi.fn(async () => undefined);
    const writeOutput = vi.fn();
    const appFactory = vi.fn(() => ({
      listen: vi.fn(
        (_port: number, callback: (error?: Error) => void) => {
          callback(listenError);
          return server;
        }
      )
    }));

    await expect(
      startServer({
        loadEnvironment: () => env,
        connect: async () => undefined,
        disconnect,
        prepareIdentityIndexes: async () => undefined,
        repositoryFactory: () => ({} as AppRepository),
        appFactory,
        writeOutput,
        registerSignalHandlers: false
      })
    ).rejects.toBe(listenError);
    expect(disconnect).toHaveBeenCalledOnce();
    expect(writeOutput).not.toHaveBeenCalled();
  });

  it("initializes every application index before repository creation and listen", async () => {
    const events: string[] = [];
    const initialModels = [EstimateItemReviewModel, EstimateBriefModel, EstimateClaudeJobModel,
      ProcurementRequestFinancialReviewModel, ProcurementMilestonePaymentRequestModel,
      ProcurementMilestonePaymentRequestRevisionModel, ProcurementMilestonePaymentRequestDecisionModel,
      ProcurementMilestonePaymentActivationModel, ProcurementMilestonePaymentRequestSubmissionModel];
    for (const model of initialModels) vi.spyOn(model, "init").mockImplementation(async () => {
      events.push(model.modelName + "-index"); return model as never;
    });
    vi.spyOn(ProjectProcurementItemModel, "init").mockImplementation(async () => {
      events.push("project-procurement-index");
      return ProjectProcurementItemModel as never;
    });
    const executionModels = [ProcurementBasketSourceReconciliationModel, ProjectClientInvitationModel, ProjectInitiationReceiptModel, EstimateRequirementModel, EstimatePreparationSnapshotModel, ProjectFinanceBaselineRevisionModel, VendorAccessIntentModel, ProcurementVendorInvitationIntentModel, VendorExecutionStateModel, VendorExecutionEventModel,
      VendorExecutionReviewModel, VendorExecutionReportReviewModel, ExecutionChangeEventModel, ...executionDeliveryModels];
    for (const model of executionModels) vi.spyOn(model, "init").mockImplementation(async () => { events.push(model.modelName + "-index"); return model as never; });
    const chatModels = [ChatNotificationModel, SalesSurveyInvitationModel, ProjectChatAttachmentModel, ProjectChatMessageModel, ProjectChatEventModel, ProjectChatStateModel, ProjectChatReadStateModel, ProjectChatParticipantAssignmentModel, ProjectChatOperationModel, ProjectChatIssueHistoryModel, ...projectAssistantModels];
    for (const model of chatModels) vi.spyOn(model, "init").mockImplementation(async () => { events.push(model.modelName + "-index"); return model as never; });
    const server = fakeServer();
    vi.spyOn(UserModel, "init").mockImplementation(async () => {
      events.push("user-index");
      return UserModel as never;
    });
    vi.spyOn(UserInvitationModel, "init").mockImplementation(async () => {
      events.push("invitation-index");
      return UserInvitationModel as never;
    });
    vi.spyOn(PasswordResetRequestModel, "init").mockImplementation(async () => {
      events.push("password-reset-index");
      return PasswordResetRequestModel as never;
    });
    prepareEstimateClientReviewIndexes.mockImplementation(async () => {
      events.push("estimate-client-review-indexes");
    });
    vi.spyOn(DesignPlanReviewRoundModel, "init").mockImplementation(async () => {
      events.push("design-plan-review-index");
      return DesignPlanReviewRoundModel as never;
    });
    vi.spyOn(DesignPlanResponseProofModel, "init").mockImplementation(async () => {
      events.push("design-plan-proof-index");
      return DesignPlanResponseProofModel as never;
    });
    vi.spyOn(ProjectWorkflowTaskModel, "init").mockImplementation(async () => {
      events.push("project-workflow-task-index");
      return ProjectWorkflowTaskModel as never;
    });
    vi.spyOn(DailyCriticalTaskReceiptModel, "init").mockImplementation(async () => {
      events.push("daily-critical-task-receipt-index");
      return DailyCriticalTaskReceiptModel as never;
    });
    vi.spyOn(DailyCriticalScheduleStateModel, "init").mockImplementation(async () => {
      events.push("daily-critical-schedule-state-index");
      return DailyCriticalScheduleStateModel as never;
    });
    vi.spyOn(ProjectFinanceBucketModel, "init").mockImplementation(async () => {
      events.push("project-finance-bucket-index");
      return ProjectFinanceBucketModel as never;
    });
    vi.spyOn(FinanceLedgerEntryModel, "init").mockImplementation(async () => {
      events.push("finance-ledger-entry-index");
      return FinanceLedgerEntryModel as never;
    });
    vi.spyOn(FinanceEntryDocumentModel, "init").mockImplementation(async () => {
      events.push("finance-entry-document-index");
      return FinanceEntryDocumentModel as never;
    });
    vi.spyOn(ProcurementReceiptCleanupJobModel, "init").mockImplementation(async () => {
      events.push("procurement-receipt-cleanup-index");
      return ProcurementReceiptCleanupJobModel as never;
    });
    vi.spyOn(ProcurementReceiptReconciliationJobModel, "init").mockImplementation(async () => {
      events.push("procurement-receipt-reconciliation-index");
      return ProcurementReceiptReconciliationJobModel as never;
    });
    vi.spyOn(AiEstimatorKnowledgeBasketModel, "init").mockImplementation(async () => {
      events.push("ai-estimator-knowledge-basket-index");
      return AiEstimatorKnowledgeBasketModel as never;
    });
    vi.spyOn(VendorBasketRequestModel, "init").mockImplementation(async () => {
      events.push("vendor-basket-request-index");
      return VendorBasketRequestModel as never;
    });
    const proposalModels = [VendorBasketProposalModel, VendorBasketProposalResourceModel, VendorBasketRequestNotificationModel];
    for (const model of proposalModels) vi.spyOn(model, "init").mockImplementation(async () => { events.push(model.modelName + "-index"); return model as never; });
    vi.spyOn(AiEstimatorKnowledgeSubBasketModel, "init").mockImplementation(async () => {
      events.push("ai-estimator-knowledge-sub-basket-index");
      return AiEstimatorKnowledgeSubBasketModel as never;
    });
    vi.spyOn(AiEstimatorKnowledgeMarginOperationModel, "init").mockImplementation(async () => {
      events.push("ai-estimator-knowledge-margin-operation-index");
      return AiEstimatorKnowledgeMarginOperationModel as never;
    });
    vi.spyOn(AiEstimatorKnowledgeMainLineModel, "init").mockImplementation(async () => {
      events.push("ai-estimator-knowledge-main-line-index");
      return AiEstimatorKnowledgeMainLineModel as never;
    });
    vi.spyOn(AiEstimatorKnowledgeRevisionModel, "init").mockImplementation(async () => {
      events.push("ai-estimator-knowledge-revision-index");
      return AiEstimatorKnowledgeRevisionModel as never;
    });
    vi.spyOn(AiEstimatorKnowledgeSectionModel, "init").mockImplementation(async () => {
      events.push("ai-estimator-knowledge-section-index");
      return AiEstimatorKnowledgeSectionModel as never;
    });
    vi.spyOn(AiEstimatorKnowledgePriceVersionModel, "init").mockImplementation(async () => {
      events.push("ai-estimator-knowledge-price-version-index");
      return AiEstimatorKnowledgePriceVersionModel as never;
    });
    vi.spyOn(AiEstimatorKnowledgeUomModel, "init").mockImplementation(async () => {
      events.push("ai-estimator-knowledge-uom-index");
      return AiEstimatorKnowledgeUomModel as never;
    });
    vi.spyOn(AiEstimatorKnowledgeVendorModel, "init").mockImplementation(async () => {
      events.push("ai-estimator-knowledge-vendor-index");
      return AiEstimatorKnowledgeVendorModel as never;
    });
    for (const model of [AiEstimatorKnowledgeMaterialSpecificationModel, AiEstimatorKnowledgeSpecificationMasterModel, AiEstimatorKnowledgeMaterialOptionModel, AiEstimatorKnowledgeMaterialNameModel, MaterialConfigurationAttachmentModel, MaterialWorkbookImportModel, MaterialVendorPriceModel]) {
      vi.spyOn(model, "init").mockImplementation(async () => { events.push(model.modelName + "-index"); return model as never; });
    }
    const vendorOnboardingModels = [VendorKpiAssessmentModel, VendorKpiRequestModel, VendorOnboardingRequestModel, VendorInductionDraftModel,
      VendorInductionQuestionnaireModel, VendorInductionRequestModel, VendorInductionSubmissionModel, VendorInductionReviewModel];
    for (const model of vendorOnboardingModels) vi.spyOn(model, "init").mockImplementation(async () => {
      events.push(model.modelName + "-index"); return model as never;
    });
    for (const model of [ProcurementVendorCertificateUploadModel, ProcurementVendorCertificateCleanupModel, ProcurementVendorSaveCommandModel]) {
      vi.spyOn(model, "init").mockImplementation(async () => { events.push(model.modelName + "-index"); return model as never; });
    }
    const basketModels = [ProcurementBasketEnquiryModel, ProcurementBasketBoqRevisionModel, ProcurementBasketInvitationModel,
      ProcurementBasketWhatsAppAccessModel, ProcurementBasketBidModel, ProcurementBasketCounterofferModel, ProcurementBasketInvitationBatchModel, ProcurementBasketAwardModel,
      ProcurementBasketAwardRevisionModel, ProcurementBasketAwardApprovalModel,
      ProcurementBasketInvoiceAssessmentModel, ProcurementBasketInvoiceAssessmentRevisionModel];
    for (const model of [ProcurementVendorCityModel, ProcurementBasketBaseRateModel, ProcurementBasketBaseRateReceiptModel, ...basketModels]) {
      vi.spyOn(model, "init").mockImplementation(async () => { events.push(model.modelName + "-index"); return model as never; });
    }
    vi.spyOn(AiEstimatorKnowledgeTaxRuleModel, "init").mockImplementation(async () => {
      events.push("ai-estimator-knowledge-tax-rule-index");
      return AiEstimatorKnowledgeTaxRuleModel as never;
    });
    vi.spyOn(AiEstimatorKnowledgeTaxVersionModel, "init").mockImplementation(async () => {
      events.push("ai-estimator-knowledge-tax-version-index");
      return AiEstimatorKnowledgeTaxVersionModel as never;
    });
    vi.spyOn(AiEstimatorKnowledgePriorityModel, "init").mockImplementation(async () => {
      events.push("ai-estimator-knowledge-priority-index");
      return AiEstimatorKnowledgePriorityModel as never;
    });
    vi.spyOn(AiEstimatorKnowledgeQualityControlOptionModel, "init").mockImplementation(async () => {
      events.push("ai-estimator-knowledge-quality-control-option-index");
      return AiEstimatorKnowledgeQualityControlOptionModel as never;
    });
    vi.spyOn(AiEstimatorKnowledgeSurfaceModel, "init").mockImplementation(async () => {
      events.push("ai-estimator-knowledge-surface-index");
      return AiEstimatorKnowledgeSurfaceModel as never;
    });
    vi.spyOn(AiEstimatorKnowledgeModeModel, "init").mockImplementation(async () => {
      events.push("ai-estimator-knowledge-mode-index");
      return AiEstimatorKnowledgeModeModel as never;
    });

    const runtime = await startServer({
      loadEnvironment: () => env,
      connect: async () => {
        events.push("connect");
      },
      disconnect: async () => undefined,
      repositoryFactory: () => {
        events.push("repository");
        return {} as AppRepository;
      },
      appFactory: () => {
        events.push("app");
        return {
          listen: vi.fn((_port: number, callback: () => void) => {
            events.push("listen");
            callback();
            return server;
          })
        };
      },
      writeOutput: () => undefined,
      registerSignalHandlers: false
    });

    expect(events).toEqual([
      "connect",
      ...initialModels.map(model => model.modelName + "-index"),
      "ProcurementBasketSourceReconciliation-index",
      "project-procurement-index",
      ...chatModels.map((model) => model.modelName + "-index"),
      "user-index",
      "invitation-index",
      ...executionModels.filter(model => model !== ProjectFinanceBaselineRevisionModel && model !== ProcurementBasketSourceReconciliationModel).map(model => model.modelName + "-index"),
      "password-reset-index",
      "estimate-client-review-indexes",
      "design-plan-review-index",
      "design-plan-proof-index",
      "project-workflow-task-index",
      "daily-critical-task-receipt-index",
      "daily-critical-schedule-state-index",
      "project-finance-bucket-index",
      "ProjectFinanceBaselineRevision-index",
      "finance-ledger-entry-index",
      "finance-entry-document-index",
      "procurement-receipt-cleanup-index",
      "procurement-receipt-reconciliation-index",
      "ai-estimator-knowledge-basket-index",
      "vendor-basket-request-index",
      ...proposalModels.map(model => model.modelName + "-index"),
      "ai-estimator-knowledge-sub-basket-index",
      "ai-estimator-knowledge-margin-operation-index",
      "ai-estimator-knowledge-main-line-index",
      "ai-estimator-knowledge-revision-index",
      "AiEstimatorKnowledgeMaterialSpecification-index",
      "AiEstimatorKnowledgeSpecificationMaster-index",
      "AiEstimatorKnowledgeMaterialOption-index",
      "AiEstimatorKnowledgeMaterialName-index",
      "MaterialConfigurationAttachment-index",
      "MaterialWorkbookImport-index",
      "MaterialVendorPrice-index",
      "ai-estimator-knowledge-section-index",
      "ai-estimator-knowledge-price-version-index",
      "ai-estimator-knowledge-uom-index",
      "ai-estimator-knowledge-vendor-index",
      ...vendorOnboardingModels.map(model => model.modelName + "-index"),
      "ProcurementVendorCertificateUpload-index",
      "ProcurementVendorCertificateCleanup-index",
      "ProcurementVendorSaveCommand-index",
      ProcurementVendorCityModel.modelName + "-index",
      ProcurementBasketBaseRateModel.modelName + "-index",
      ProcurementBasketBaseRateReceiptModel.modelName + "-index",
      ...basketModels.map(model => model.modelName + "-index"),
      "ai-estimator-knowledge-tax-rule-index",
      "ai-estimator-knowledge-tax-version-index",
      "ai-estimator-knowledge-priority-index",
      "ai-estimator-knowledge-quality-control-option-index",
      "ai-estimator-knowledge-surface-index",
      "ai-estimator-knowledge-mode-index",
      "repository",
      "app",
      "listen"
    ]);
    await runtime.stop();
  });

  it("prepares all application indexes after optional database preparation and before construction or listen", async () => {
    const events: string[] = [];
    const server = fakeServer();

    const runtime = await startServer({
      loadEnvironment: () => env,
      connect: async () => {
        events.push("connect");
      },
      prepareDatabase: async () => {
        events.push("database-preparation");
      },
      // The application-wide seam takes precedence over the historical alias.
      prepareIdentityIndexes: async () => undefined,
      prepareApplicationIndexes: async () => {
        events.push("application-indexes");
      },
      repositoryFactory: () => {
        events.push("repository");
        return {} as AppRepository;
      },
      appFactory: () => {
        events.push("app");
        return {
          listen: vi.fn((_port: number, callback: () => void) => {
            events.push("listen");
            callback();
            return server;
          })
        };
      },
      disconnect: async () => undefined,
      writeOutput: () => undefined,
      registerSignalHandlers: false
    });

    expect(events).toEqual([
      "connect",
      "database-preparation",
      "application-indexes",
      "repository",
      "app",
      "listen"
    ]);
    await runtime.stop();
  });

  it("disconnects and never constructs or listens when application index readiness fails", async () => {
    const failure = new Error("application index collision");
    const disconnect = vi.fn(async () => undefined);
    const repositoryFactory = vi.fn();
    const server = fakeServer();
    const listen = vi.fn((_port: number, callback: () => void) => {
      callback();
      return server;
    });
    const appFactory = vi.fn(() => ({ listen }));
    const writeOutput = vi.fn();
    const smtpPassword = "index-failure-smtp-password";
    const smtpUsername = "index-failure-smtp-user";

    const outcome = await startServer({
      loadEnvironment: () => ({
        ...env,
        mailDelivery: {
          kind: "smtp" as const,
          publicFrontendUrl: "https://app.example.test",
          host: "smtp.example.test",
          port: 587,
          tlsMode: "starttls" as const,
          username: smtpUsername,
          password: smtpPassword,
          from: "Lisno <mail@example.test>",
          deliveryTimeoutMs: 120_000
        }
      }),
      connect: async () => undefined,
      disconnect,
      prepareIdentityIndexes: async () => undefined,
      prepareApplicationIndexes: async () => {
        throw failure;
      },
      repositoryFactory,
      appFactory,
      writeOutput,
      registerSignalHandlers: false
    }).then(
      (runtime) => ({ kind: "started" as const, runtime }),
      (error: unknown) => ({ kind: "failed" as const, error })
    );

    if (outcome.kind === "started") await outcome.runtime.stop();

    expect(outcome.kind).toBe("failed");
    if (outcome.kind === "failed") {
      expect(outcome.error).toBe(failure);
      expect(String(outcome.error)).not.toContain(smtpUsername);
      expect(String(outcome.error)).not.toContain(smtpPassword);
    }
    expect(disconnect).toHaveBeenCalledOnce();
    expect(repositoryFactory).not.toHaveBeenCalled();
    expect(appFactory).not.toHaveBeenCalled();
    expect(listen).not.toHaveBeenCalled();
    expect(writeOutput).not.toHaveBeenCalled();
  });

  it("disconnects exactly once and never constructs or listens when identity index readiness fails", async () => {
    const failure = new Error("identity index collision");
    const disconnect = vi.fn(async () => undefined);
    const repositoryFactory = vi.fn();
    const appFactory = vi.fn();
    const writeOutput = vi.fn();

    await expect(startServer({
      loadEnvironment: () => env,
      connect: async () => undefined,
      disconnect,
      prepareIdentityIndexes: async () => {
        throw failure;
      },
      repositoryFactory,
      appFactory,
      writeOutput,
      registerSignalHandlers: false
    })).rejects.toBe(failure);

    expect(disconnect).toHaveBeenCalledOnce();
    expect(repositoryFactory).not.toHaveBeenCalled();
    expect(appFactory).not.toHaveBeenCalled();
    expect(writeOutput).not.toHaveBeenCalled();
  });

  it("injects every disabled delivery boundary without constructing an external provider", async () => {
    const server = fakeServer();
    const appFactory = vi.fn(() => ({
      listen: vi.fn((_port: number, callback: () => void) => {
        callback();
        return server;
      })
    }));

    const runtime = await startServer({
      loadEnvironment: () => env,
      connect: async () => undefined,
      disconnect: async () => undefined,
      prepareIdentityIndexes: async () => undefined,
      repositoryFactory: () => ({} as AppRepository),
      appFactory,
      writeOutput: () => undefined,
      registerSignalHandlers: false
    });

    expect(createSmtpInvitationMailer).not.toHaveBeenCalled();
    expect(createSmtpEstimateMailer).not.toHaveBeenCalled();
    expect(createSmtpPasswordResetMailer).not.toHaveBeenCalled();
    expect(createSmtpDesignPlanMailer).not.toHaveBeenCalled();
    expect(createSendGridInvitationMailer).not.toHaveBeenCalled();
    expect(createSendGridEstimateMailer).not.toHaveBeenCalled();
    expect(createSendGridPasswordResetMailer).not.toHaveBeenCalled();
    expect(createSendGridDesignPlanMailer).not.toHaveBeenCalled();
    expect(appFactory).toHaveBeenCalledWith(expect.objectContaining({
      chatMentionMailer: {deliveryKind: "disabled"},
      invitationMailer: { deliveryKind: "disabled" },
      passwordResetMailer: { deliveryKind: "disabled" },
      estimateMailer: { deliveryKind: "disabled" },
      designPlanMailer: { deliveryKind: "disabled" },
      clientPortalUrl: "http://localhost:5173/client"
    }));
    await runtime.stop();
  });

  it("maps one complete SMTP union through every mail factory without exposing credentials to the app", async () => {
    const smtp = {
      kind: "smtp" as const,
      publicFrontendUrl: "https://app.example.test",
      host: "smtp.example.test",
      port: 587,
      tlsMode: "starttls" as const,
      username: "smtp-user",
      password: "smtp-password",
      from: "Lisno Invitations <invitations@example.test>",
      deliveryTimeoutMs: 120_000
    };
    const externalMailer = {
      deliveryKind: "external" as const,
      sendInvitation: vi.fn(async () => undefined)
    };
    const externalEstimateMailer = {
      deliveryKind: "external" as const,
      send: vi.fn(async () => ({ kind: "sent" as const }))
    };
    const externalPasswordResetMailer = {
      deliveryKind: "external" as const,
      sendResetLink: vi.fn(async () => undefined),
      sendPasswordChanged: vi.fn(async () => undefined)
    };
    const externalDesignPlanMailer = {
      deliveryKind: "external" as const,
      sendDesignPlan: vi.fn(async () => ({ kind: "sent" as const }))
    };
    const externalChatMailer = {deliveryKind: "external" as const, sendMention: vi.fn(async () => undefined)};
    createSmtpChatMentionMailer.mockReturnValue(externalChatMailer);
    createSmtpInvitationMailer.mockReturnValue(externalMailer);
    createSmtpEstimateMailer.mockReturnValue(externalEstimateMailer);
    createSmtpPasswordResetMailer.mockReturnValue(externalPasswordResetMailer);
    createSmtpDesignPlanMailer.mockReturnValue(externalDesignPlanMailer);
    const server = fakeServer();
    const appFactory = vi.fn(() => ({
      listen: vi.fn((_port: number, callback: () => void) => {
        callback();
        return server;
      })
    }));

    const runtime = await startServer({
      loadEnvironment: () => ({ ...env, mailDelivery: smtp }),
      connect: async () => undefined,
      disconnect: async () => undefined,
      prepareIdentityIndexes: async () => undefined,
      repositoryFactory: () => ({} as AppRepository),
      appFactory,
      writeOutput: () => undefined,
      registerSignalHandlers: false
    });

    expect(createSmtpInvitationMailer).toHaveBeenCalledOnce();
    expect(createSmtpInvitationMailer).toHaveBeenCalledWith(smtp);
    expect(createSmtpChatMentionMailer).toHaveBeenCalledWith(smtp);
    expect(createSmtpEstimateMailer).toHaveBeenCalledOnce();
    expect(createSmtpEstimateMailer).toHaveBeenCalledWith(smtp);
    expect(createSmtpPasswordResetMailer).toHaveBeenCalledOnce();
    expect(createSmtpPasswordResetMailer).toHaveBeenCalledWith(smtp);
    expect(createSmtpDesignPlanMailer).toHaveBeenCalledOnce();
    expect(createSmtpDesignPlanMailer).toHaveBeenCalledWith(smtp);
    expect(createSendGridInvitationMailer).not.toHaveBeenCalled();
    expect(createSendGridEstimateMailer).not.toHaveBeenCalled();
    expect(createSendGridPasswordResetMailer).not.toHaveBeenCalled();
    expect(createSendGridDesignPlanMailer).not.toHaveBeenCalled();
    expect(appFactory).toHaveBeenCalledWith(expect.objectContaining({
      chatMentionMailer: externalChatMailer,
      invitationMailer: externalMailer,
      passwordResetMailer: externalPasswordResetMailer,
      estimateMailer: externalEstimateMailer,
      designPlanMailer: externalDesignPlanMailer,
      clientPortalUrl: "https://app.example.test/client"
    }));

    const capturedDependencies = appFactory.mock.calls[0]?.[0];
    const capturedJson = JSON.stringify(capturedDependencies);
    expect(capturedJson).not.toContain(smtp.username);
    expect(capturedJson).not.toContain(smtp.password);
    const portalUrl = new URL(String(capturedDependencies?.clientPortalUrl));
    expect({
      username: portalUrl.username,
      password: portalUrl.password,
      search: portalUrl.search,
      hash: portalUrl.hash,
      pathname: portalUrl.pathname
    }).toEqual({
      username: "",
      password: "",
      search: "",
      hash: "",
      pathname: "/client"
    });
    await runtime.stop();
  });

  it("maps one complete SendGrid union through every SendGrid factory without exposing credentials to the app", async () => {
    const sendGrid = {
      kind: "sendgrid_web_api" as const,
      publicFrontendUrl: "https://app.example.test",
      apiKey: "SG.server-fabricated-private-key",
      from: "Lisno <mail@example.test>",
      deliveryTimeoutMs: 120_000
    };
    const invitationMailer = {
      deliveryKind: "external" as const,
      sendInvitation: vi.fn(async () => undefined)
    };
    const estimateMailer = {
      deliveryKind: "external" as const,
      send: vi.fn(async () => ({ kind: "sent" as const }))
    };
    const passwordResetMailer = {
      deliveryKind: "external" as const,
      sendResetLink: vi.fn(async () => undefined),
      sendPasswordChanged: vi.fn(async () => undefined)
    };
    const designPlanMailer = {
      deliveryKind: "external" as const,
      sendDesignPlan: vi.fn(async () => ({ kind: "sent" as const }))
    };
    const chatMentionMailer = {deliveryKind: "external" as const, sendMention: vi.fn(async () => undefined)};
    createSendGridChatMentionMailer.mockReturnValue(chatMentionMailer);
    createSendGridInvitationMailer.mockReturnValue(invitationMailer);
    createSendGridEstimateMailer.mockReturnValue(estimateMailer);
    createSendGridPasswordResetMailer.mockReturnValue(passwordResetMailer);
    createSendGridDesignPlanMailer.mockReturnValue(designPlanMailer);
    const server = fakeServer();
    const appFactory = vi.fn(() => ({
      listen: vi.fn((_port: number, callback: () => void) => {
        callback();
        return server;
      })
    }));

    const runtime = await startServer({
      loadEnvironment: () => ({ ...env, mailDelivery: sendGrid }),
      connect: async () => undefined,
      disconnect: async () => undefined,
      prepareIdentityIndexes: async () => undefined,
      repositoryFactory: () => ({} as AppRepository),
      appFactory,
      writeOutput: () => undefined,
      registerSignalHandlers: false
    });

    expect(createSendGridInvitationMailer).toHaveBeenCalledOnce();
    expect(createSendGridInvitationMailer).toHaveBeenCalledWith(sendGrid);
    expect(createSendGridChatMentionMailer).toHaveBeenCalledWith(sendGrid);
    expect(createSendGridEstimateMailer).toHaveBeenCalledOnce();
    expect(createSendGridEstimateMailer).toHaveBeenCalledWith(sendGrid);
    expect(createSendGridPasswordResetMailer).toHaveBeenCalledOnce();
    expect(createSendGridPasswordResetMailer).toHaveBeenCalledWith(sendGrid);
    expect(createSendGridDesignPlanMailer).toHaveBeenCalledOnce();
    expect(createSendGridDesignPlanMailer).toHaveBeenCalledWith(sendGrid);
    expect(createSmtpInvitationMailer).not.toHaveBeenCalled();
    expect(createSmtpEstimateMailer).not.toHaveBeenCalled();
    expect(createSmtpPasswordResetMailer).not.toHaveBeenCalled();
    expect(createSmtpDesignPlanMailer).not.toHaveBeenCalled();
    expect(appFactory).toHaveBeenCalledWith(expect.objectContaining({
      chatMentionMailer,
      invitationMailer,
      passwordResetMailer,
      estimateMailer,
      designPlanMailer,
      clientPortalUrl: "https://app.example.test/client"
    }));

    const capturedDependencies = appFactory.mock.calls[0]?.[0];
    const capturedJson = JSON.stringify(capturedDependencies);
    expect(capturedJson).not.toContain(sendGrid.apiKey);
    expect(capturedJson).not.toContain(sendGrid.from);
    const portalUrl = new URL(String(capturedDependencies?.clientPortalUrl));
    expect({
      username: portalUrl.username,
      password: portalUrl.password,
      search: portalUrl.search,
      hash: portalUrl.hash,
      pathname: portalUrl.pathname
    }).toEqual({
      username: "",
      password: "",
      search: "",
      hash: "",
      pathname: "/client"
    });
    await runtime.stop();
  });

  it("disconnects without listening when SendGrid construction fails with a bounded secret-safe error", async () => {
    const sendGrid = {
      kind: "sendgrid_web_api" as const,
      publicFrontendUrl: "https://app.example.test",
      apiKey: "SG.server-construction-private-key",
      from: "Lisno Private Sender <mail@example.test>",
      deliveryTimeoutMs: 120_000
    };
    const failure = new MailDeliveryError("SENDGRID_AUTH_FAILED");
    createSendGridInvitationMailer.mockImplementation(() => {
      throw failure;
    });
    const disconnect = vi.fn(async () => undefined);
    const repositoryFactory = vi.fn();
    const appFactory = vi.fn();
    const writeOutput = vi.fn();

    const outcome = await startServer({
      loadEnvironment: () => ({ ...env, mailDelivery: sendGrid }),
      connect: async () => undefined,
      disconnect,
      prepareIdentityIndexes: async () => undefined,
      repositoryFactory,
      appFactory,
      writeOutput,
      registerSignalHandlers: false
    }).then(
      (runtime) => ({ kind: "started" as const, runtime }),
      (error: unknown) => ({ kind: "failed" as const, error })
    );

    if (outcome.kind === "started") await outcome.runtime.stop();

    expect(outcome.kind).toBe("failed");
    if (outcome.kind === "failed") {
      expect(outcome.error).toBe(failure);
      const exposed = `${String(outcome.error)} ${JSON.stringify(outcome.error)}`;
      expect(exposed).not.toContain(sendGrid.apiKey);
      expect(exposed).not.toContain(sendGrid.from);
      expect(exposed).not.toContain("mail@example.test");
    }
    expect(createSendGridInvitationMailer).toHaveBeenCalledOnce();
    expect(createSendGridInvitationMailer).toHaveBeenCalledWith(sendGrid);
    expect(createSendGridEstimateMailer).not.toHaveBeenCalled();
    expect(createSendGridPasswordResetMailer).not.toHaveBeenCalled();
    expect(createSendGridDesignPlanMailer).not.toHaveBeenCalled();
    expect(repositoryFactory).not.toHaveBeenCalled();
    expect(appFactory).not.toHaveBeenCalled();
    expect(writeOutput).not.toHaveBeenCalled();
    expect(disconnect).toHaveBeenCalledOnce();
  });

  it("does not connect when environment loading rejects a partial SMTP group", async () => {
    const connect = vi.fn();

    await expect(startServer({
      loadEnvironment: () => {
        throw new Error("Mail delivery configuration must be supplied as one complete group.");
      },
      connect,
      registerSignalHandlers: false
    })).rejects.toThrow("Mail delivery configuration must be supplied as one complete group.");

    expect(connect).not.toHaveBeenCalled();
  });

  it("runs receipt, chat, vendor photo and certificate cleanup without overlap and drains them on shutdown", async () => {
    const server = fakeServer();
    let tick: (() => void) | undefined;
    let releaseRun: (() => void) | undefined;
    let releaseChat: (() => void) | undefined;
    let releaseVendorPhotos: (() => void) | undefined;
    let releaseCertificates: (() => void) | undefined;
    const cleanupCertificates = vi.fn(() => new Promise<void>(resolve => { releaseCertificates = resolve; }));
    const cleanupChat = vi.fn(() => new Promise<void>(resolve => { releaseChat = resolve; }));
    const cleanupVendorPhotos = vi.fn(() => new Promise<void>(resolve => { releaseVendorPhotos = resolve; }));
    const maintenanceRunner = vi.fn(
      () => new Promise<void>((resolve) => {
        releaseRun = resolve;
      })
    );
    const intervalHandle = { unref: vi.fn() };
    const schedule = vi.fn((callback: () => void, _intervalMs: number) => {
      tick = callback;
      return intervalHandle;
    });
    const clear = vi.fn();
    const disconnect = vi.fn(async () => undefined);

    const runtime = await startServer({
      loadEnvironment: () => env,
      connect: async () => undefined,
      disconnect,
      prepareApplicationIndexes: async () => undefined,
      repositoryFactory: () => ({} as AppRepository),
      appFactory: () => ({
        listen: vi.fn((_port: number, callback: () => void) => {
          callback();
          return server;
        }),
        cleanupProjectChatAttachments: cleanupChat,
        cleanupProcurementVendorPhotos: cleanupVendorPhotos,
        cleanupProcurementVendorCertificates: cleanupCertificates
      }),
      receiptMaintenanceIntervalMs: 30_000,
      receiptMaintenanceRunner: maintenanceRunner,
      scheduleReceiptMaintenanceInterval: schedule,
      clearReceiptMaintenanceInterval: clear,
      writeOutput: () => undefined,
      registerSignalHandlers: false
    });

    expect(schedule).toHaveBeenCalledWith(expect.any(Function), 30_000);
    expect(intervalHandle.unref).toHaveBeenCalledOnce();
    tick?.();
    tick?.();
    await Promise.resolve();
    expect(maintenanceRunner).toHaveBeenCalledOnce();
    expect(cleanupChat).toHaveBeenCalledOnce();
    expect(cleanupVendorPhotos).toHaveBeenCalledOnce();
    expect(cleanupCertificates).toHaveBeenCalledOnce();

    let stopped = false;
    const stopping = runtime.stop().then(() => {
      stopped = true;
    });
    await Promise.resolve();
    expect(clear).toHaveBeenCalledOnce();
    expect(stopped).toBe(false);
    releaseRun?.();
    await Promise.resolve();
    expect(stopped).toBe(false);
    releaseChat?.();
    await Promise.resolve();
    expect(stopped).toBe(false);
    expect(disconnect).not.toHaveBeenCalled();
    releaseVendorPhotos?.();
    await Promise.resolve();
    expect(stopped).toBe(false);
    expect(disconnect).not.toHaveBeenCalled();
    releaseCertificates?.();
    await stopping;
    expect(disconnect).toHaveBeenCalledOnce();
    tick?.();
    expect(maintenanceRunner).toHaveBeenCalledOnce();
  });
});
