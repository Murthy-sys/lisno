import { vendorOnboardingMailContent } from "./vendor-onboarding-mail-template.js";
import type { VendorKpiMailer } from "./vendor-kpi-mailer.js";
import { createIsolatedSendGridTransport, parseSendGridMailbox, safeSendGridDeliveryError, type MailDeliveryConfig, type SendGridTransport } from "./sendgrid-transport.js";

export function createSendGridVendorKpiMailer(config: Extract<MailDeliveryConfig, { kind: "sendgrid_web_api" }>, transport: SendGridTransport = createIsolatedSendGridTransport(config)): Extract<VendorKpiMailer, { deliveryKind: "external" }> {
  const sender = parseSendGridMailbox(config.from);
  return { deliveryKind: "external", async sendRequest(message) {
    const { recipient } = message;
    try {
      await transport.send({ from: sender, to: { name: recipient.name, email: recipient.email },
        ...vendorOnboardingMailContent(message, config.publicFrontendUrl) });
    } catch (error) { throw safeSendGridDeliveryError(error); }
  } };
}
