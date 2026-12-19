import addressparser from "nodemailer/lib/addressparser/index.js";
import { z } from "zod";

import type { MailDeliveryConfig } from "../services/sendgrid-transport.js";

export type { MailDeliveryConfig } from "../services/sendgrid-transport.js";

const SMTP_KEYS = [
  "SMTP_HOST",
  "SMTP_PORT",
  "SMTP_TLS_MODE",
  "SMTP_USERNAME",
  "SMTP_PASSWORD",
  "SMTP_FROM"
] as const;
const SMTP_RELATED_KEYS = [
  ...SMTP_KEYS,
  "SMTP_TLS_REJECT_UNAUTHORIZED",
  "SMTP_DELIVERY_TIMEOUT_SECONDS"
] as const;
const SENDGRID_KEYS = ["SENDGRID_API_KEY", "SENDGRID_FROM"] as const;
const SENDGRID_RELATED_KEYS = [
  ...SENDGRID_KEYS,
  "SENDGRID_DELIVERY_TIMEOUT_SECONDS"
] as const;

const DEFAULT_SMTP_DELIVERY_TIMEOUT_SECONDS = 120;
const DEFAULT_SENDGRID_DELIVERY_TIMEOUT_SECONDS = 120;

const CONTROL_CHARACTERS = /[\u0000-\u001F\u007F-\u009F]/u;

function isHttpOrigin(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === "http:" || url.protocol === "https:") &&
      url.username === "" &&
      url.password === "" &&
      url.pathname === "/" &&
      url.search === "" &&
      url.hash === "";
  } catch {
    return false;
  }
}

function isHttpsOrigin(value: string): boolean {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function isSingleMailbox(value: string): boolean {
  if (CONTROL_CHARACTERS.test(value)) return false;
  const parsed = addressparser(value);
  if (parsed.length !== 1 || !("address" in parsed[0]!)) return false;
  return z.string().email().safeParse(parsed[0].address).success;
}

const environmentSchema = z.object({
  NODE_ENV: z.string().optional(),
  RENDER_SERVICE_ID: z.string().optional(),
  RENDER_EXTERNAL_URL: z.string().optional(),
  PORT: z.coerce.number().int().positive().default(3000),
  MONGODB_URI: z
    .string()
    .default("mongodb://127.0.0.1:27017/lisno?replicaSet=rs0"),
  JWT_SECRET: z.string().min(32),
  JWT_EXPIRES_IN_SECONDS: z.coerce
    .number()
    .int()
    .min(60)
    .max(86_400)
    .default(86_400),
  CORS_ORIGIN: z
    .string()
    .default("http://localhost:5173")
    .transform((value) =>
      value
        .split(",")
        .map((origin) => origin.trim())
        .filter(Boolean)
    )
    .pipe(z.array(z.string().url()).min(1)),
  UPLOADS_DIR: z.string().default("uploads"),
  MAX_UPLOAD_MB: z.coerce.number().positive().default(25),
  VENDOR_ACCESS_DELIVERY_ENABLED: z.enum(["true", "false"]).default("true"),
  EXECUTION_REMINDERS_ENABLED: z.enum(["true", "false"]).default("true"),
  KEY_COLLECTION_REMINDERS_ENABLED: z.enum(["true", "false"]).default("true"),
  ANTHROPIC_API_KEY: z.string().trim().optional(),
  LISNO_ESTIMATE_CLAUDE_MODEL: z.string().trim().regex(/^claude-[a-z0-9.-]+$/).optional(),
  PROJECT_CHAT_AI_ENABLED: z.enum(["true", "false"]).default("true"),
  ASK_LISNO_ENABLED: z.enum(["true", "false"]).default("true"),
  ASSISTANT_SERVICE_URL: z.string().optional(),
  ASSISTANT_SERVICE_TOKEN: z.string().optional(),
  PROJECT_CHAT_AI_DAILY_TOKEN_LIMIT: z.coerce.number().int().min(1).max(100_000_000).default(1_000_000),
  CHAT_ATTACHMENTS_ENABLED: z.enum(["true", "false"]).default("true"),
  CHAT_ATTACHMENT_MAX_FILE_MB: z.coerce.number().int().min(1).max(50).default(50),
  CHAT_ATTACHMENT_MAX_MESSAGE_MB: z.coerce.number().int().min(1).max(100).default(100),
  CHAT_ATTACHMENT_MAX_COUNT: z.coerce.number().int().min(1).max(10).default(10),
  CHAT_ATTACHMENT_MAX_TRANSFERS: z.coerce.number().int().min(1).max(2).default(2),
  CHAT_ATTACHMENT_MAX_STAGED_COUNT: z.coerce.number().int().min(1).max(20).default(20),
  CHAT_ATTACHMENT_MAX_STAGED_MB: z.coerce.number().int().min(1).max(200).default(200),
  CHAT_ATTACHMENT_TTL_SECONDS: z.coerce.number().int().min(60).max(86_400).default(86_400),
  CHAT_RECORDING_MAX_SECONDS: z.coerce.number().int().min(1).max(300).default(300),
  OCR_LEASE_SECONDS: z.coerce.number().int().positive().default(300),
  OCR_MAX_ATTEMPTS: z.coerce.number().int().positive().default(5),
  OCR_RETRY_INITIAL_SECONDS: z.coerce.number().positive().default(30),
  OCR_RETRY_MAX_SECONDS: z.coerce.number().positive().default(900),
  OCR_CONFIDENCE_FLOOR: z.coerce.number().min(0).max(1).default(0.2),
  OCR_WORKER_TOKEN: z.string().min(32),
  API_DOCS_ENABLED: z.enum(["true", "false"]).optional(),
  PUBLIC_FRONTEND_URL: z.string().optional(),
  SIGNOFF_AGREEMENT_TEMPLATE_PATH: z.string().trim().min(1).optional(),
  CLIENT_SIGNOFF_ONLINE_PAYMENT_URL: z.string().url().refine(value => value.startsWith("https://"), "Use an HTTPS payment URL.").optional(),
  CLIENT_SIGNOFF_UPI_INSTRUCTIONS: z.string().trim().min(1).max(500).optional(),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.string().optional(),
  SMTP_TLS_MODE: z.string().optional(),
  SMTP_USERNAME: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  SMTP_FROM: z.string().optional(),
  SMTP_TLS_REJECT_UNAUTHORIZED: z.string().optional(),
  SMTP_DELIVERY_TIMEOUT_SECONDS: z.coerce.number().int().min(30).max(600).optional(),
  SENDGRID_API_KEY: z.string().optional(),
  SENDGRID_FROM: z.string().optional(),
  SENDGRID_DELIVERY_TIMEOUT_SECONDS: z.coerce.number().int().min(30).max(600).optional(),
  ALLOW_DEMO_ACCOUNT_EXTERNAL_EMAIL: z.string().optional()
}).superRefine((environment, context) => {
  if (environment.CHAT_ATTACHMENT_MAX_MESSAGE_MB < environment.CHAT_ATTACHMENT_MAX_FILE_MB ||
      environment.CHAT_ATTACHMENT_MAX_STAGED_MB < environment.CHAT_ATTACHMENT_MAX_MESSAGE_MB ||
      environment.CHAT_ATTACHMENT_MAX_STAGED_COUNT < environment.CHAT_ATTACHMENT_MAX_COUNT) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["CHAT_ATTACHMENT_MAX_STAGED_MB"], message: "Chat staged limits must cover a complete message, and a message must allow the file limit." });
  }
  if (environment.OCR_RETRY_MAX_SECONDS < environment.OCR_RETRY_INITIAL_SECONDS) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["OCR_RETRY_MAX_SECONDS"],
      message: "OCR_RETRY_MAX_SECONDS must be at least OCR_RETRY_INITIAL_SECONDS."
    });
  }
  const smtpSupplied = SMTP_KEYS.filter((key) => environment[key] !== undefined);
  const anySmtpSettingSupplied = SMTP_RELATED_KEYS.some(
    (key) => environment[key] !== undefined
  );
  const sendGridSupplied = SENDGRID_KEYS.filter(
    (key) => environment[key] !== undefined
  );
  const anySendGridSettingSupplied = SENDGRID_RELATED_KEYS.some(
    (key) => environment[key] !== undefined
  );

  if (anySmtpSettingSupplied && anySendGridSettingSupplied) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["SENDGRID_API_KEY"],
      message: "SMTP and SendGrid Web API configuration are mutually exclusive."
    });
    return;
  }

  const frontendUrlSupplied = environment.PUBLIC_FRONTEND_URL !== undefined;
  if (
    (anySmtpSettingSupplied &&
      (smtpSupplied.length !== SMTP_KEYS.length || !frontendUrlSupplied)) ||
    (!anySmtpSettingSupplied && !anySendGridSettingSupplied && frontendUrlSupplied)
  ) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["SMTP_HOST"],
      message: "Mail delivery configuration must be supplied as one complete group."
    });
    return;
  }
  if (
    anySendGridSettingSupplied &&
    (sendGridSupplied.length !== SENDGRID_KEYS.length || !frontendUrlSupplied)
  ) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["SENDGRID_API_KEY"],
      message: "Mail delivery configuration must be supplied as one complete group."
    });
    return;
  }
  if (!anySmtpSettingSupplied && !anySendGridSettingSupplied) return;

  if (!isHttpOrigin(environment.PUBLIC_FRONTEND_URL!)) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["PUBLIC_FRONTEND_URL"], message: "PUBLIC_FRONTEND_URL must be an HTTP(S) origin." });
  }
  if (
    environment.NODE_ENV === "production" &&
    !isHttpsOrigin(environment.PUBLIC_FRONTEND_URL!)
  ) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["PUBLIC_FRONTEND_URL"], message: "PUBLIC_FRONTEND_URL must use HTTPS in production." });
  }

  if (anySendGridSettingSupplied) {
    if (
      !environment.SENDGRID_API_KEY?.trim() ||
      environment.SENDGRID_API_KEY !== environment.SENDGRID_API_KEY.trim() ||
      CONTROL_CHARACTERS.test(environment.SENDGRID_API_KEY) ||
      /\s/u.test(environment.SENDGRID_API_KEY)
    ) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["SENDGRID_API_KEY"], message: "SENDGRID_API_KEY is invalid." });
    }
    if (!isSingleMailbox(environment.SENDGRID_FROM!)) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["SENDGRID_FROM"], message: "SENDGRID_FROM must contain one valid mailbox." });
    }
    return;
  }

  if (
    !environment.SMTP_HOST!.trim() ||
    environment.SMTP_HOST !== environment.SMTP_HOST!.trim() ||
    CONTROL_CHARACTERS.test(environment.SMTP_HOST!) ||
    /\s/u.test(environment.SMTP_HOST!)
  ) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["SMTP_HOST"], message: "SMTP_HOST is invalid." });
  }
  const port = Number(environment.SMTP_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["SMTP_PORT"], message: "SMTP_PORT is invalid." });
  }
  if (environment.SMTP_TLS_MODE !== "implicit" && environment.SMTP_TLS_MODE !== "starttls") {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["SMTP_TLS_MODE"], message: "SMTP_TLS_MODE is invalid." });
  }
  for (const key of ["SMTP_USERNAME", "SMTP_PASSWORD"] as const) {
    if (!environment[key]?.trim() || CONTROL_CHARACTERS.test(environment[key]!)) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: [key], message: `${key} is invalid.` });
    }
  }
  if (!isSingleMailbox(environment.SMTP_FROM!)) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["SMTP_FROM"], message: "SMTP_FROM must contain one valid mailbox." });
  }
  if (
    environment.SMTP_TLS_REJECT_UNAUTHORIZED !== undefined &&
    environment.SMTP_TLS_REJECT_UNAUTHORIZED !== "true"
  ) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["SMTP_TLS_REJECT_UNAUTHORIZED"],
      message: "SMTP certificate verification cannot be disabled."
    });
  }
}).transform((environment) => {
  const {
    PUBLIC_FRONTEND_URL,
    SMTP_HOST,
    SMTP_PORT,
    SMTP_TLS_MODE,
    SMTP_USERNAME,
    SMTP_PASSWORD,
    SMTP_FROM,
    SMTP_TLS_REJECT_UNAUTHORIZED: _tlsVerification,
    SMTP_DELIVERY_TIMEOUT_SECONDS,
    SENDGRID_API_KEY,
    SENDGRID_FROM,
    SENDGRID_DELIVERY_TIMEOUT_SECONDS,
    ALLOW_DEMO_ACCOUNT_EXTERNAL_EMAIL,
    API_DOCS_ENABLED,
    ...base
  } = environment;
  const allowDemoAccountExternalEmail =
    ALLOW_DEMO_ACCOUNT_EXTERNAL_EMAIL === "true";
  const apiDocsEnabled = API_DOCS_ENABLED === undefined
    ? environment.NODE_ENV !== "production"
    : API_DOCS_ENABLED === "true";
  const mailDelivery: MailDeliveryConfig = SENDGRID_API_KEY !== undefined
    ? {
        kind: "sendgrid_web_api",
        publicFrontendUrl: new URL(PUBLIC_FRONTEND_URL!).origin,
        apiKey: SENDGRID_API_KEY,
        from: SENDGRID_FROM!.trim(),
        deliveryTimeoutMs:
          (SENDGRID_DELIVERY_TIMEOUT_SECONDS ??
            DEFAULT_SENDGRID_DELIVERY_TIMEOUT_SECONDS) * 1_000
      }
    : SMTP_HOST !== undefined
      ? {
        kind: "smtp",
        publicFrontendUrl: new URL(PUBLIC_FRONTEND_URL!).origin,
        host: SMTP_HOST,
        port: Number(SMTP_PORT),
        tlsMode: SMTP_TLS_MODE as "implicit" | "starttls",
        username: SMTP_USERNAME!,
        password: SMTP_PASSWORD!,
        from: SMTP_FROM!.trim(),
        deliveryTimeoutMs:
          (SMTP_DELIVERY_TIMEOUT_SECONDS ?? DEFAULT_SMTP_DELIVERY_TIMEOUT_SECONDS) * 1_000
      }
      : { kind: "disabled" };
  return {
    ...base,
    mailDelivery,
    allowDemoAccountExternalEmail,
    apiDocsEnabled
  };
});

export type LoadedEnvironment = z.infer<typeof environmentSchema>;

export const loadEnvironment = (
  input: Record<string, string | undefined> = process.env
) => environmentSchema.parse(input);


/** Effective feature intent from the normal validated runtime configuration. */
export function resolveRuntimeFeatures(environment: LoadedEnvironment) {
  return {
    materialConfiguration: true,
    askLisno: environment.ASK_LISNO_ENABLED === "true",
    projectChatAI: environment.PROJECT_CHAT_AI_ENABLED === "true",
    chatAttachments: environment.CHAT_ATTACHMENTS_ENABLED === "true",
    executionReminders: environment.EXECUTION_REMINDERS_ENABLED === "true",
    keyCollectionReminders: environment.KEY_COLLECTION_REMINDERS_ENABLED === "true",
    vendorAccessDelivery: environment.VENDOR_ACCESS_DELIVERY_ENABLED === "true"
  };
}
export type RuntimeFeatures = ReturnType<typeof resolveRuntimeFeatures>;
