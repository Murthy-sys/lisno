import type { VendorKpiMailMessage } from "./vendor-kpi-mailer.js";
import { escapeMailHtml } from "./smtp-transport.js";

export function vendorOnboardingMailContent(message: VendorKpiMailMessage, publicFrontendUrl: string) {
  const sections: { text: string; html: string }[] = [];
  function form(label: string, path: string, value: { rawToken: string; expiresAt: string }) {
    const url = `${publicFrontendUrl}/${path}#token=${encodeURIComponent(value.rawToken)}`;
    sections.push({ text: `${label}: ${url}\nThis link expires at ${value.expiresAt} and can be submitted once.`,
      html: `<p><a href="${escapeMailHtml(url)}">${escapeMailHtml(label)}</a><br>This link expires at ${escapeMailHtml(value.expiresAt)} and can be submitted once.</p>` });
  }
  function status(value: string) { sections.push({ text: value, html: `<p>${escapeMailHtml(value)}</p>` }); }
  if (message.kpi) form("Complete KPI self-assessment", "vendor-kpi", message.kpi);
  else status("KPI self-assessment: already submitted.");
  if (message.induction) {
    form("Complete vendor induction", "vendor-induction", message.induction);
    if (message.induction.changeNote) status(`Procurement's requested changes: ${message.induction.changeNote}`);
  } else status(message.inductionStatus === "approved" ? "Vendor induction: approved by Procurement." : "Vendor induction: submitted and awaiting Procurement review.");
  const conclusion = "Please complete each outstanding form. Procurement will record its KPI rating and verify your induction before your vendor onboarding is complete. If this is a replacement request, use these links instead of earlier links for the same outstanding forms.";
  return { subject: "Your Lisno vendor KPI and induction",
    text: `Hello ${message.recipient.name},\n\n${sections.map(section => section.text).join("\n\n")}\n\n${conclusion}`,
    html: `<!doctype html><html><body><p>Hello ${escapeMailHtml(message.recipient.name)},</p>${sections.map(section => section.html).join("")}<p>${conclusion}</p></body></html>` };
}
