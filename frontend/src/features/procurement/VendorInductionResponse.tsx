import { useEffect, useRef, useState } from "react";
import type { VendorInductionSubmission } from "../../../../shared/knowledge/vendorInduction";
import { vendorInductionQuestionVisible } from "../../../../shared/knowledge/vendorInduction";
import { Button } from "../../components/ui/Button";
import { InlineMessage } from "../../components/ui/InlineMessage";
import { inductionAnswerText } from "./VendorInductionFields";
import { downloadStaffVendorInductionAttachment, revealVendorInductionBanking } from "./vendorInductionApi";

export function VendorInductionResponse({ submission, vendorId, canRevealBanking = false }: { submission: VendorInductionSubmission; vendorId: string; canRevealBanking?: boolean }) {
  const [error, setError] = useState(""); const [busy, setBusy] = useState<string | null>(null);
  const [account, setAccount] = useState<string | null>(null); const [revealing, setRevealing] = useState(false);
  const revealEpoch = useRef(0);
  useEffect(() => { revealEpoch.current += 1; setAccount(null); setRevealing(false); return () => { revealEpoch.current += 1; }; }, [vendorId, submission.id, canRevealBanking]);
  async function reveal() {
    if (!canRevealBanking || revealing) return; setRevealing(true); setError(""); const epoch = revealEpoch.current;
    try { const result = await revealVendorInductionBanking(vendorId, submission.id); if (epoch === revealEpoch.current) setAccount(result.accountNumber); }
    catch { if (epoch === revealEpoch.current) setError("Bank details could not be shown. Refresh your access and try again."); }
    finally { if (epoch === revealEpoch.current) setRevealing(false); }
  }
  const questions = submission.questionnaire.questions.filter(question => question.enabled && question.key !== "confirm_account_number" && vendorInductionQuestionVisible(question, submission.answers));
  const sections = [...new Set(questions.map(question => question.section))];
  async function download(id: string) {
    if (busy) return; setBusy(id); setError("");
    try {
      const result = await downloadStaffVendorInductionAttachment(vendorId, id);
      const url = URL.createObjectURL(result.blob); const anchor = document.createElement("a");
      anchor.href = url; anchor.download = result.filename ?? submission.attachments?.find(file => file.id === id)?.filename ?? "vendor-document"; anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { setError("This document could not be downloaded. Refresh your access and try again."); } finally { setBusy(null); }
  }
  return <section className="vendor-induction__response" aria-label="Vendor response"><h3>Vendor answers</h3><p>Submitted {new Date(submission.submittedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })} · Questionnaire version {submission.questionnaireVersion}</p>
    {error ? <InlineMessage tone="error">{error}</InlineMessage> : null}
    {sections.map(section => <details key={section} className="vendor-induction__checklist-section" open onToggle={event => { if (!event.currentTarget.open) { revealEpoch.current += 1; setAccount(null); setRevealing(false); } }}><summary>{section}</summary><dl className="vendor-induction__checklist-grid">{questions.filter(question => question.section === section).map(question => {
      const answer = submission.answers.find(entry => entry.questionId === question.id);
      const fileIds = answer && ["file", "files"].includes(question.type) ? Array.isArray(answer.value) ? answer.value : [String(answer.value)] : [];
      return <div key={question.id}><dt>{question.prompt}</dt><dd>{fileIds.length ? fileIds.map(id => <Button key={id} variant="secondary" busy={busy === id} disabled={!!busy} onClick={() => void download(id)}>{submission.attachments?.find(file => file.id === id)?.filename ?? "Download document"}</Button>) : answer ? question.key === "account_number" ? <><span>{canRevealBanking && account ? account : "••••••••"}</span>{canRevealBanking ? <Button variant="quiet" busy={revealing} onClick={() => account ? setAccount(null) : void reveal()}>{account ? "Hide account number" : "Show account number"}</Button> : null}</> : inductionAnswerText(question, answer, submission.attachments) : "No answer"}</dd></div>;
    })}</dl></details>)}
  </section>;
}
