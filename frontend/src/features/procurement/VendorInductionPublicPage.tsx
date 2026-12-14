import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ApiError } from "../../api/client";
import { Button } from "../../components/ui/Button";
import { InlineMessage } from "../../components/ui/InlineMessage";
import { PageState } from "../../components/ui/PageState";
import type { VendorInductionAttachment, VendorInductionPublicInspection, VendorInductionPublicSubmitInput, VendorInductionSubmissionReceipt } from "../../../../shared/knowledge/vendorInduction";
import { vendorInductionQuestionVisible } from "../../../../shared/knowledge/vendorInduction";
import { procurementRequestKey } from "./procurementPresentation";
import { inspectPublicVendorInduction, submitPublicVendorInduction } from "./vendorInductionApi";
import { consumeVendorInductionToken, releaseVendorInductionToken } from "./vendorInductionTokenVault";
import { inductionAnswers, inductionQuestionError, inductionAnswerText, VendorInductionQuestionField, type InductionValues } from "./VendorInductionFields";
import "./vendorKpi.css";
import "./vendorInduction.css";

const CLAIMANT = Symbol("vendor-induction-public-page");
type Inspection = { state: "checking" } | { state: "unavailable" } | { state: "ready"; detail: VendorInductionPublicInspection };
const unavailableError = (error: unknown) => error instanceof ApiError && [400, 401, 403, 404, 409, 410].includes(error.status);
const recorded = (value: string) => value.trim() || "Not recorded";

export function VendorInductionPublicPage() {
  const claimed = useRef(false);
  const token = useRef<string | null>(null);
  if (!claimed.current) { claimed.current = true; token.current = consumeVendorInductionToken(CLAIMANT); }
  const inspectPromise = useRef<Promise<VendorInductionPublicInspection> | null>(null);
  const command = useRef<VendorInductionPublicSubmitInput | null>(null);
  const [inspection, setInspection] = useState<Inspection>({ state: "checking" });
  const [receipt, setReceipt] = useState<VendorInductionSubmissionReceipt | null>(null);
  const [values, setValues] = useState<InductionValues>({});
  const [attachments, setAttachments] = useState<VendorInductionAttachment[]>([]);
  const [uploadsBusy, setUploadsBusy] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);
  const [reviewing, setReviewing] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useLayoutEffect(() => {
    releaseVendorInductionToken(CLAIMANT);
    let robots = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    const previous = robots?.content;
    if (!robots) { robots = document.createElement("meta"); robots.name = "robots"; document.head.appendChild(robots); }
    robots.content = "noindex,nofollow,noarchive";
    return () => { if (previous === undefined) robots?.remove(); else if (robots) robots.content = previous; };
  }, []);
  useEffect(() => {
    if (!token.current) { setInspection({ state: "unavailable" }); return; }
    inspectPromise.current ??= inspectPublicVendorInduction(token.current);
    let active = true;
    void inspectPromise.current.then(
      (detail) => { if (active) setInspection({ state: "ready", detail }); },
      () => { if (active) { token.current = null; setInspection({ state: "unavailable" }); } }
    );
    return () => { active = false; };
  }, []);

  const questions = inspection.state === "ready" ? inspection.detail.questionnaire.questions.filter((question) => question.enabled) : [];
  const answers = inductionAnswers(questions, values);
  const visible = questions.filter((question) => vendorInductionQuestionVisible(question, answers));
  const fieldError = (question: typeof questions[number]) => question.id === "confirm_account_number" && values[question.id] !== values.account_number ? "Account numbers must match." : inductionQuestionError(question, values[question.id]);
  const invalid = visible.find(question => fieldError(question));
  const sections = [...new Set(visible.map(question => question.section))];

  async function submit() {
    if (inspection.state !== "ready" || !token.current || busy || uploadsBusy > 0 || invalid) return;
    if (!command.current || JSON.stringify(command.current.answers) !== JSON.stringify(answers)) command.current = { token: token.current, idempotencyKey: procurementRequestKey(), answers };
    setBusy(true); setError("");
    try {
      const saved = await submitPublicVendorInduction(command.current);
      token.current = null; command.current = null; setValues({}); setAttachments([]); setReceipt(saved);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 400) { setReviewing(false); setAttempted(true); setError(cause.message); }
      else if (unavailableError(cause)) { token.current = null; command.current = null; setInspection({ state: "unavailable" }); }
      else setError("Your answers could not be confirmed. Retry to check or complete this submission.");
    } finally { setBusy(false); }
  }

  return <main className="vendor-kpi vendor-kpi--public vendor-induction vendor-induction--public" aria-labelledby="vendor-induction-public-title">
    <header className="vendor-kpi__public-header"><p className="vendor-kpi__eyebrow">Lisno · Vendor induction</p><h1 id="vendor-induction-public-title">Vendor induction</h1><p>Answer the questions requested by Procurement. Your submission will be reviewed before induction is approved.</p></header>
    {receipt ? <section className="vendor-kpi__receipt" role="status"><h2>Answers submitted</h2><p>Procurement has received your answers for review. They will contact you if anything needs to change.</p><p>If your KPI self-assessment is still outstanding, complete it using the KPI link in your email. Submission alone does not activate your vendor profile.</p><p>Submitted {new Date(receipt.submittedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}.</p></section> : inspection.state === "checking" ? <PageState state="loading" message="Checking your induction link…" /> : inspection.state === "unavailable" ? <PageState state="error" message="This induction link is unavailable or has already been used. Contact your Procurement representative for a new request." /> : <>
      <section className="vendor-kpi__public-identity" aria-label="Vendor details"><div><span>Vendor name</span><strong>{inspection.detail.vendor.name}</strong></div><dl><div><dt>Vendor type</dt><dd>{inspection.detail.vendor.vendorType === "execution" ? "Execution vendor" : "Supplier"}</dd></div><div><dt>Work profile</dt><dd>{recorded(inspection.detail.vendor.workProfile)}</dd></div><div><dt>Representative</dt><dd>{recorded(inspection.detail.vendor.representativeName)}</dd></div><div><dt>Position</dt><dd>{recorded(inspection.detail.vendor.representativePosition)}</dd></div></dl></section>
      {inspection.detail.changeNote ? <InlineMessage tone="warning">Procurement requested changes: {inspection.detail.changeNote}</InlineMessage> : null}
      <p className="vendor-kpi__meta">Questionnaire version {inspection.detail.questionnaire.version}. This link expires {new Date(inspection.detail.expiresAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })} and can be used once.</p>
      {error ? <InlineMessage tone="error">{error}</InlineMessage> : null}
      {reviewing ? <section className="vendor-induction__review" aria-label="Review answers"><h2>Review your answers</h2><p>Submit when the answers are complete. Procurement will review them before induction is approved.</p><dl>{visible.map((question) => <div key={question.id}><dt>{question.prompt}</dt><dd>{answers.find((answer) => answer.questionId === question.id) ? inductionAnswerText(question, answers.find((answer) => answer.questionId === question.id)!, attachments) : "Not answered"}</dd></div>)}</dl><div className="vendor-induction__actions"><Button variant="secondary" disabled={busy} onClick={() => setReviewing(false)}>Edit answers</Button><Button busy={busy} onClick={() => void submit()}>Submit answers</Button></div></section> : <form ref={formRef} className="vendor-induction__form" aria-label="Vendor induction questions" onSubmit={(event) => { event.preventDefault(); setAttempted(true); if (!invalid && !uploadsBusy) { setReviewing(true); setError(""); } else if (invalid) { requestAnimationFrame(() => { const field = document.getElementById(`induction-question-${invalid.id}`); const panel = field?.closest("details"); if (panel) panel.open = true; field?.querySelector<HTMLElement>("input,select,textarea")?.focus(); }); } }} noValidate>
        {sections.map((section, index) => <details key={section} className="vendor-induction__checklist-section" open={inspection.detail.questionnaire.template !== "general_vendor_v1" || index === 0 || attempted}>
          <summary>{section}</summary><div className="vendor-induction__checklist-grid">{visible.filter(question => question.section === section).map(question => <div id={`induction-question-${question.id}`} key={question.id} className={question.type === "paragraph" || question.type === "declaration" ? "vendor-induction__checklist-wide" : undefined}>
            <VendorInductionQuestionField question={question} value={values[question.id]} error={attempted ? fieldError(question) ?? undefined : undefined} token={token.current} attachments={attachments} onAttachment={file => setAttachments(current => [...current, file])} onUploadBusy={uploading => setUploadsBusy(current => Math.max(0, current + (uploading ? 1 : -1)))} terms={inspection.detail.questionnaire.terms} onChange={value => setValues(current => ({ ...current, [question.id]: value }))} />
          </div>)}</div>
        </details>)}
        {attempted && invalid ? <InlineMessage tone="error">Please complete the highlighted questions before reviewing your answers.</InlineMessage> : null}
        <Button type="submit" disabled={uploadsBusy > 0}>Review answers</Button>
      </form>}
    </>}
  </main>;
}
