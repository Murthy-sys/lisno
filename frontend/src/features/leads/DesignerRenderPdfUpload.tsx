import { useId, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { ApiError } from "../../api/client";
import type { EstimateDesignUpload, OriginalRenderReview } from "../../api/types";
import { Button } from "../../components/ui/Button";
import { Field, FileInput } from "../../components/ui/Field";
import { ProgressBar } from "../../components/ui/ProgressBar";
import { DocumentPdfAction } from "../estimates/QuotationPdfViewer";
import { useRefreshDesignWorkflow } from "../workflow/useRefreshDesignWorkflow";
import { startDesignRenders, uploadEstimateDesign } from "./estimateDesignApi";
import { downloadDesignerRenderPdf, downloadDesignerReviewedRenderPdf, sendRenderPdf } from "./renderPdfApi";

type Props = {
  estimateId: string;
  designPlanVersion?: number;
  draft?: EstimateDesignUpload;
  review?: OriginalRenderReview | null;
  readOnly: boolean;
  refreshing: boolean;
  refreshFailed: boolean;
  onRefresh: () => void;
  submissionBlocker: string | null;
  onUploaded?: () => void;
  onSubmitted?: () => void;
};

export function DesignerRenderPdfUpload({
  estimateId, designPlanVersion, draft, review, readOnly, refreshing, refreshFailed, onRefresh, submissionBlocker, onUploaded, onSubmitted
}: Props) {
  const headingId = useId();
  const blockerId = useId();
  const fileId = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File>();
  const [progress, setProgress] = useState<number>();
  const [fileError, setFileError] = useState("");
  const refresh = useRefreshDesignWorkflow({ includeClientPlans: true });
  const recover = useMutation({
    mutationFn: (version: number) => startDesignRenders(estimateId, version),
    onSuccess: async () => { await refresh(); },
    onError: async (error) => {
      if (error instanceof ApiError && error.status === 409) await refresh();
    }
  });
  const upload = useMutation({
    mutationFn: (pdf: File) => uploadEstimateDesign(estimateId, pdf, setProgress, "renders"),
    onSuccess: async () => {
      setFile(undefined);
      if (fileInput.current) fileInput.current.value = "";
      await refresh();
      onUploaded?.();
    },
    onSettled: () => setProgress(undefined)
  });
  const send = useMutation({
    mutationFn: ({ id, version }: { id: string; version: number }) => sendRenderPdf(estimateId, id, version),
    onSuccess: async () => {
      await refresh();
      onSubmitted?.();
    },
    onError: async (error) => {
      if (error instanceof ApiError && error.status === 409) await refresh();
    }
  });
  const busy = refreshing || refreshFailed;
  const draftReady = draft?.originalRenderPdf === true && draft.extractionStatus === "estimator_review";

  return <section className="estimate-design-uploads estimate-design-uploads--designer" aria-labelledby={headingId} aria-busy={refreshing || undefined}>
    <header className="estimate-design-uploads__header">
      <h2 id={headingId}>{readOnly && review && review.status !== "resend_required" ? "Submitted render" : "Upload renders"}</h2>
    </header>
    {refreshFailed ? <div role="alert"><p>The render draft could not be checked.</p>
      <Button variant="secondary" disabled={refreshing} onClick={onRefresh}>Refresh renders</Button></div> : null}
    {review?.status === "resend_required" ? <div className="estimate-design-uploads__readiness">
      <p>The original render PDF is unavailable. Upload and send the original PDF again for Client review.</p>
      {review.canStartRenderRecovery && designPlanVersion === review.designPlanVersion && readOnly ? <Button variant="secondary"
        busy={recover.isPending} busyLabel="Opening render upload…" disabled={busy || recover.isSuccess}
        onClick={() => recover.mutate(review.designPlanVersion)}>Start render resend</Button> : null}
      {recover.isError ? <p role="alert">{recover.error instanceof ApiError ? recover.error.message : "The render upload could not be opened. Try again."}</p> : null}
    </div> : review ? <div className="estimate-design-uploads__readiness">
      <p><strong>{review.filename}</strong> · {review.status === "pending" ? "Awaiting Client render review" : review.status === "approved" ? "Render review complete" : "Changes requested"}</p>
      {review.decisionNote ? <p>{review.decisionNote}</p> : null}
      <DocumentPdfAction documentKey={review.roundId} title={review.filename} label="View render PDF" documentLabel="Submitted render PDF" fallbackFilename="render.pdf"
        getFile={(signal) => downloadDesignerReviewedRenderPdf(review.roundId, signal)} />
    </div> : null}
    {draftReady ? <div className="estimate-design-uploads__readiness">
      <p><strong>{draft.originalFilename}</strong></p>
      <DocumentPdfAction documentKey={draft.id} title={draft.originalFilename} label={review && review.status !== "resend_required" ? "View draft render PDF" : "View render PDF"} documentLabel="Render PDF" fallbackFilename="render.pdf"
        getFile={(signal) => downloadDesignerRenderPdf(draft.id, signal)} />
    </div> : null}
    {!readOnly ? <>
      <form onSubmit={(event) => {
        event.preventDefault();
        if (!file || upload.isPending || send.isPending || busy) return;
        setProgress(0);
        upload.mutate(file);
      }}>
        <Field id={fileId} label="Render PDF file" error={fileError}>{(control) => <FileInput {...control} ref={fileInput} accept="application/pdf,.pdf" disabled={upload.isPending || send.isPending || busy}
          onChange={(event) => {
            const selected = event.currentTarget.files?.[0];
            const valid = !selected || selected.type === "application/pdf" || /\.pdf$/iu.test(selected.name);
            setFile(valid ? selected : undefined);
            setFileError(valid ? "" : "Choose a PDF file.");
            upload.reset();
            send.reset();
          }} />}</Field>
        <Button type="submit" variant="secondary" busy={upload.isPending} busyLabel="Uploading render PDF…"
          disabled={!file || busy || send.isPending}>{draftReady ? "Replace draft render PDF" : "Upload render PDF"}</Button>
      </form>
      {progress !== undefined ? <ProgressBar value={progress} label="Uploading render PDF" /> : null}
      {upload.isError ? <p role="alert">{upload.error instanceof ApiError ? upload.error.message : "The render PDF could not be uploaded. Try again."}</p> : null}
      {draftReady && submissionBlocker ? <p id={blockerId}>{submissionBlocker}</p> : null}
      {draftReady ? <Button busy={send.isPending} busyLabel="Sending render…" aria-describedby={submissionBlocker ? blockerId : undefined}
        disabled={busy || upload.isPending || Boolean(file) || Boolean(submissionBlocker) || designPlanVersion === undefined || send.isSuccess}
        onClick={() => {
          if (designPlanVersion !== undefined) send.mutate({ id: draft.id, version: designPlanVersion });
        }}>Send render to client</Button> : null}
      {send.isError ? <p role="alert">{send.error instanceof ApiError ? send.error.message : "The render PDF could not be sent. Try again."}</p> : null}
      {send.isSuccess ? <p role="status">{send.data.deliveryStatus === "failed" || send.data.deliveryStatus === "disabled"
        ? "The render PDF is available for Client review. The notification email could not be sent."
        : "Render PDF sent for Client review."}</p> : null}
    </> : null}
  </section>;
}
