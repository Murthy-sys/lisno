import { vendorOnboardingMailContent } from "./vendor-onboarding-mail-template.js";
import nodemailer from "nodemailer";
import type { VendorKpiMailer } from "./vendor-kpi-mailer.js";
import { createIsolatedSmtpTransport, parseMailbox, safeMailDeliveryError, type MailDeliveryConfig } from "./smtp-transport.js";

export function createSmtpVendorKpiMailer(config: Extract<MailDeliveryConfig, { kind: "smtp" }>): Extract<VendorKpiMailer, { deliveryKind: "external" }> {
  const sender = parseMailbox(config.from);
  const transport = nodemailer.createTransport(createIsolatedSmtpTransport(config));
  return { deliveryKind: "external", async sendRequest(message) {
    const { recipient } = message;
    try {
      await transport.sendMail({ from: sender, to: { name: recipient.name, address: recipient.email },
        ...vendorOnboardingMailContent(message, config.publicFrontendUrl),
        disableFileAccess: true, disableUrlAccess: true, xMailer: false });
    } catch (error) { throw safeMailDeliveryError(error); }
  } };
}
