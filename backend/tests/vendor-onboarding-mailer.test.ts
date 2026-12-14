import { describe, expect, it, vi } from "vitest";
import { vendorOnboardingMailContent } from "../src/services/vendor-onboarding-mail-template.js";
import { createSendGridVendorKpiMailer } from "../src/services/sendgrid-vendor-kpi-mailer.js";
import { createSmtpVendorKpiMailer } from "../src/services/smtp-vendor-kpi-mailer.js";
import type { VendorKpiMailMessage } from "../src/services/vendor-kpi-mailer.js";
import { deriveVendorActivation } from "../src/domain/vendor-readiness.js";

const { sendMail } = vi.hoisted(() => ({ sendMail: vi.fn(async () => ({})) }));
vi.mock("nodemailer", () => ({ default: { createTransport: () => ({ sendMail }) } }));
const message: VendorKpiMailMessage = { recipient: { name: "Synthetic <vendor>", email: "vendor@example.invalid" },
  kpi: { rawToken: "k".repeat(43), expiresAt: "2026-12-15T00:00:00Z" },
  induction: { rawToken: "i".repeat(43), expiresAt: "2026-12-15T00:00:00Z", changeNote: "Replace <old> evidence" }, inductionStatus: "changes_requested" };

describe("vendor onboarding email", () => {
  it("includes both secure links, labels, independent expiries and escaped vendor text", () => {
    const content = vendorOnboardingMailContent(message, "https://example.invalid");
    expect(content.subject).toContain("KPI and induction");
    expect(content.text).toContain("Complete KPI self-assessment: https://example.invalid/vendor-kpi#token=");
    expect(content.text).toContain("Complete vendor induction: https://example.invalid/vendor-induction#token=");
    expect(content.html).toContain("Synthetic &lt;vendor&gt;"); expect(content.html).toContain("Replace &lt;old&gt; evidence");
    expect(content.html).not.toContain("<old>");
  });
  it("includes only outstanding links and accurate already-submitted or approved descriptions", () => {
    expect(vendorOnboardingMailContent({ ...message, kpi: null }, "https://example.invalid").text).not.toContain("/vendor-kpi#");
    expect(vendorOnboardingMailContent({ ...message, kpi: null }, "https://example.invalid").text).toContain("already submitted");
    const approved = vendorOnboardingMailContent({ ...message, induction: null, inductionStatus: "approved" }, "https://example.invalid");
    expect(approved.text).toContain("approved by Procurement"); expect(approved.text).not.toContain("/vendor-induction#");
    expect(vendorOnboardingMailContent({ ...message, induction: null, inductionStatus: "awaiting_review" }, "https://example.invalid").text).toContain("awaiting Procurement review");
  });
  it("uses one SendGrid transport call for both forms", async () => {
    const send = vi.fn(async () => undefined);
    const mailer = createSendGridVendorKpiMailer({ kind: "sendgrid_web_api", apiKey: "synthetic-test", from: "Lisno <noreply@example.invalid>", publicFrontendUrl: "https://example.invalid" }, { send });
    await mailer.sendRequest(message);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]![0]).toMatchObject(vendorOnboardingMailContent(message, "https://example.invalid"));
  });
  it("uses one SMTP transport call for both forms", async () => {
    sendMail.mockClear();
    const mailer = createSmtpVendorKpiMailer({ kind: "smtp", host: "localhost", port: 2525, secure: false, from: "Lisno <noreply@example.invalid>", publicFrontendUrl: "https://example.invalid" } as Parameters<typeof createSmtpVendorKpiMailer>[0]);
    await mailer.sendRequest(message);
    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(sendMail.mock.calls[0]![0]).toMatchObject({ ...vendorOnboardingMailContent(message, "https://example.invalid"), disableFileAccess: true, disableUrlAccess: true });
  });
});

describe("three vendor activation gates", () => {
  for (const vendorSelfKpiComplete of [false, true]) for (const procurementKpiComplete of [false, true]) for (const inductionApproved of [false, true]) {
    it(`requires all gates for self=${vendorSelfKpiComplete}, procurement=${procurementKpiComplete}, induction=${inductionApproved}`, () => {
      const gates = { vendorSelfKpiComplete, procurementKpiComplete, inductionApproved, profileComplete: false, physicalAddressVerified: false };
      expect(deriveVendorActivation("active", gates).effectiveStatus).toBe(vendorSelfKpiComplete && procurementKpiComplete && inductionApproved ? "active" : "under_review");
      expect(deriveVendorActivation("inactive", gates).effectiveStatus).toBe("inactive");
      expect(deriveVendorActivation("archived", gates).effectiveStatus).toBe("archived");
    });
  }
});
