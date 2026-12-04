import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { hasFrontendPermission } from "../../auth/authorization";
import { Button } from "../../components/ui/Button";
import { Dialog } from "../../components/ui/Dialog";
import { DownloadButton } from "../../components/ui/DownloadButton";
import { DocumentPdfAction } from "../estimates/QuotationPdfViewer";
import { clientDesignSignoffProjectKey } from "./clientDesignSignoffApi";
import { acceptSignoffAgreement, generateSignoffAgreement, getAgreementPdf, getSignoffAgreement, publishSignoffAgreement, signoffAgreementKey, signoffPaymentsKey, type SignoffAgreement } from "./designSignoffEvidenceApi";
import "./signoffEvidence.css";

export function useSignoffAgreement(projectId: string, enabled: boolean, sourceDigest?: string) {
  const { user, authorization, reviewSession } = useAuth();
  return useQuery({ queryKey: [...signoffAgreementKey(projectId), user?.id, user?.role, reviewSession?.id, sourceDigest],
    queryFn: ({ signal }) => getSignoffAgreement(projectId, signal), enabled: enabled && Boolean(projectId && user) && hasFrontendPermission(authorization, "projects.signoff_agreement.read"), retry: false });
}

function AgreementPdf({ projectId, documentId, thumbnail = false, onAvailable }: {
  projectId: string; documentId: string; thumbnail?: boolean; onAvailable?: (value: boolean) => void;
}) {
  const [preview, setPreview] = useState<{ url: string; documentId: string } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let objectUrl: string | undefined;
    setFailed(false);
    onAvailable?.(false);
    void getAgreementPdf(projectId, documentId, controller.signal).then(({ blob }) => {
      if (controller.signal.aborted) return;
      if (!blob.size || blob.type !== "application/pdf") throw new Error("Invalid agreement PDF");
      objectUrl = URL.createObjectURL(blob);
      setPreview({ url: objectUrl, documentId });
      onAvailable?.(true);
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => { controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [projectId, documentId, onAvailable]);
  if (failed) return thumbnail ? <span className="signoff-evidence__pdf-mark" aria-hidden="true">PDF</span> : <p role="status">The PDF preview could not be loaded. Reopen the agreement to try again.</p>;
  if (preview?.documentId !== documentId) return thumbnail ? <span className="signoff-evidence__pdf-mark" aria-hidden="true">PDF</span> : <p role="status">Loading Terms and Conditions…</p>;
  return <iframe title={thumbnail ? "Accepted PDF thumbnail" : "Terms and Conditions PDF"} src={`${preview.url}#toolbar=0&navpanes=0&page=1${thumbnail ? "&view=Fit" : ""}`} tabIndex={thumbnail ? -1 : 0}
    aria-hidden={thumbnail || undefined} className={thumbnail ? "signoff-evidence__thumbnail" : "signoff-evidence__pdf"} />;
}

function AgreementDownload({ projectId, documentId, fileName }: { projectId: string; documentId: string; fileName: string }) {
  return <DownloadButton label="Download PDF" loadingLabel="Downloading…" errorMessage="The agreement could not be downloaded." fallbackFilename={fileName}
    getFile={() => getAgreementPdf(projectId, documentId)} />;
}

export function AcceptedAgreements({ projectId, accepted }: { projectId: string; accepted: SignoffAgreement["accepted"] }) {
  if (!accepted.length) return null;
  return <div className="signoff-evidence__records">
    <h4>Accepted agreements</h4>
    <ul>{accepted.map((record, index) => <li key={record.id}>
      {index === 0 ? <AgreementPdf projectId={projectId} documentId={record.documentId} thumbnail /> : <span className="signoff-evidence__pdf-mark" aria-hidden="true">PDF</span>}
      <span><strong>{record.fileName}</strong><br /><time dateTime={record.acceptedAt}>{new Date(record.acceptedAt).toLocaleDateString("en-IN", { dateStyle: "medium" })}</time></span>
      <AgreementDownload projectId={projectId} documentId={record.documentId} fileName={record.fileName} />
    </li>)}</ul>
  </div>;
}

export function SignedOffAgreementDocuments({ projectId }: { projectId: string }) {
  const { user, authorization } = useAuth();
  const allowed = user?.role === "super_admin" && hasFrontendPermission(authorization, "projects.signoff_agreement.read");
  const query = useSignoffAgreement(projectId, allowed);
  if (!allowed) return null;
  const signed = query.data?.accepted.flatMap(record => record.signedOffAt ? [{ ...record, signedOffAt: record.signedOffAt }] : []) ?? [];
  return <section className="signoff-evidence" aria-label="Signed-off agreements">
    {query.isPending ? <p role="status">Loading supporting documents…</p>
      : query.isError ? <div role="alert"><p>Supporting documents could not be loaded.</p>
        <Button variant="secondary" disabled={query.isFetching} onClick={() => void query.refetch()}>Retry supporting documents</Button>
      </div>
      : signed.length ? <div className="signoff-evidence__records"><ul>{signed.map(record => <li key={record.id}>
        <span className="signoff-evidence__pdf-mark" aria-hidden="true">PDF</span>
        <div>
          <strong>{record.fileName}</strong>
          <p>Accepted <time dateTime={record.acceptedAt}>{agreementDate(record.acceptedAt)}</time></p>
          <p>Signed off <time dateTime={record.signedOffAt}>{agreementDate(record.signedOffAt)}</time></p>
        </div>
        <div>
          <DocumentPdfAction documentKey={record.documentId} title={record.fileName} label="View agreement PDF"
            documentLabel="Terms and Conditions" fallbackFilename={record.fileName}
            getFile={signal => getAgreementPdf(projectId, record.documentId, signal)} />
          <AgreementDownload projectId={projectId} documentId={record.documentId} fileName={record.fileName} />
        </div>
      </li>)}</ul></div> : <p>No signed-off agreement is available yet.</p>}
  </section>;
}

function agreementDate(value: string) {
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(value));
}

export function SignoffAgreementAcceptance({ projectId, sourceDigest, agreement, disabled }: { projectId: string; sourceDigest: string; agreement: SignoffAgreement; disabled: boolean }) {
  const client = useQueryClient();
  const triggerRef = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useState<NonNullable<SignoffAgreement["current"]> | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [documentAvailable, setDocumentAvailable] = useState(false);
  const generation = useMutation({
    mutationFn: () => generateSignoffAgreement(projectId, sourceDigest),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: signoffAgreementKey(projectId) });
    },
    onError: (error) => {
      if (error instanceof ApiError && error.status === 409) {
        void client.invalidateQueries({ queryKey: clientDesignSignoffProjectKey(projectId) });
      }
    }
  });
  const { mutate: generate, isIdle: generationIdle } = generation;
  const generationRequestedFor = useRef<string | null>(null);
  const shouldGenerate = agreement.canGenerate === true && !agreement.current && !disabled;
  useEffect(() => {
    if (!shouldGenerate || !generationIdle || generationRequestedFor.current === sourceDigest) return;
    generationRequestedFor.current = sourceDigest;
    generate();
  }, [shouldGenerate, generationIdle, generate, sourceDigest]);

  const action = useMutation({
    mutationFn: (documentId: string) => acceptSignoffAgreement(projectId, { documentId, sourceDigest }),
    onSuccess: async () => {
      await Promise.all([client.invalidateQueries({ queryKey: signoffAgreementKey(projectId) }), client.invalidateQueries({ queryKey: signoffPaymentsKey(projectId) }), client.invalidateQueries({ queryKey: clientDesignSignoffProjectKey(projectId) })]);
      setSelected(null);
    },
    onError: (error) => {
      if (error instanceof ApiError && error.status === 409) void client.invalidateQueries({ queryKey: signoffAgreementKey(projectId) });
    }
  });
  return <>
    {agreement.current ? <label className="design-signoff__confirmation">
      <input ref={triggerRef} className="ui-checkbox" type="checkbox" checked={agreement.currentAccepted} disabled={disabled || agreement.currentAccepted}
        onChange={() => { action.reset(); setAccepted(false); setDocumentAvailable(false); setSelected(agreement.current); }} />
      Review and accept the Terms and Conditions
    </label> : generation.isError ? <div role="alert">
      <p>{generation.error instanceof ApiError ? generation.error.message : "The Terms and Conditions PDF could not be generated."}</p>
      {agreement.canGenerate ? <Button variant="secondary" disabled={disabled} onClick={() => generate()}>Retry agreement generation</Button> : null}
    </div> : generation.isPending || shouldGenerate && generationIdle
      ? <p role="status">Preparing the Terms and Conditions PDF…</p>
      : <p role="status">The Terms and Conditions PDF is not available yet. Ask Lisno for the approved agreement.</p>}
    <AcceptedAgreements projectId={projectId} accepted={agreement.accepted} />
    {selected ? <Dialog title="Terms and Conditions" eyebrow="Client design signoff" className="signoff-evidence__dialog"
      onClose={() => setSelected(null)} busy={action.isPending} returnFocusRef={triggerRef}>
      <div className="ui-dialog__body signoff-evidence__dialog-body">
        <AgreementPdf projectId={projectId} documentId={selected.id} onAvailable={setDocumentAvailable} />
        <AgreementDownload projectId={projectId} documentId={selected.id} fileName={selected.fileName} />
        <label className="design-signoff__confirmation">
          <input className="ui-checkbox" type="checkbox" checked={accepted} disabled={!documentAvailable || action.isPending}
            onChange={event => setAccepted(event.target.checked)} />
          I have read and accept the Terms and Conditions for this approved design.
        </label>
        {action.isError ? <p role="alert">{action.error instanceof ApiError ? action.error.message : "Acceptance could not be saved. Please try again."}</p> : null}
      </div>
      <div className="ui-dialog__actions">
        <Button variant="secondary" onClick={() => setSelected(null)} disabled={action.isPending}>Cancel</Button>
        <Button busy={action.isPending} disabled={!documentAvailable || !accepted || agreement.current?.id !== selected.id || disabled} onClick={() => action.mutate(selected.id)}>Save acceptance</Button>
      </div>
    </Dialog> : null}
  </>;
}

export function StaffSignoffAgreements({ projectId, canPublish = false }: { projectId: string; canPublish?: boolean }) {
  const { authorization } = useAuth();
  const canRead = hasFrontendPermission(authorization, "projects.signoff_agreement.read");
  const query = useSignoffAgreement(projectId, canRead);
  const client = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File>();
  const publish = useMutation({
    mutationFn: (value: File) => publishSignoffAgreement(projectId, value),
    onSuccess: async () => {
      setFile(undefined);
      if (input.current) input.current.value = "";
      await Promise.all([client.invalidateQueries({ queryKey: signoffAgreementKey(projectId) }), client.invalidateQueries({ queryKey: signoffPaymentsKey(projectId) }), client.invalidateQueries({ queryKey: clientDesignSignoffProjectKey(projectId) })]);
    }
  });
  const accepted = canRead && !query.isError ? query.data?.accepted ?? [] : [];
  if (!canRead || (!canPublish && !accepted.length)) return null;
  return <section className="signoff-evidence" aria-label="Terms and Conditions">
    {canPublish ? <>
      <h3>Terms and Conditions</h3>
      {query.isPending ? <p role="status">Loading agreement…</p> : query.isError ? <p role="alert">The current agreement could not be loaded.</p> :
        query.data?.current ? <p>Current PDF: {query.data.current.fileName}</p> : <p>No agreement PDF has been published.</p>}
      <form className="signoff-evidence__form" onSubmit={event => { event.preventDefault(); if (file && !publish.isPending) publish.mutate(file); }}>
        <label>Approved Terms and Conditions PDF <input ref={input} type="file" accept="application/pdf,.pdf" disabled={publish.isPending}
          onChange={event => { setFile(event.target.files?.[0]); publish.reset(); }} /></label>
        <Button type="submit" busy={publish.isPending} disabled={!file}>Publish PDF</Button>
      </form>
      {publish.isError ? <p role="alert">{publish.error instanceof ApiError ? publish.error.message : "The PDF could not be published."}</p> : null}
    </> : null}
    <AcceptedAgreements projectId={projectId} accepted={accepted} />
  </section>;
}
