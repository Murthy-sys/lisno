import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { hasFrontendPermission } from "../../auth/authorization";
import { Button } from "../../components/ui/Button";
import { Field, Input } from "../../components/ui/Field";
import { InlineMessage } from "../../components/ui/InlineMessage";
import { procurementError } from "../procurement/procurementPresentation";
import { getVendorWorkDetail, uploadVendorWorkImage, vendorWorkKeys, type VendorWorkTask } from "../vendor/vendorWorkApi";
import { executionKeys, type ExecutionWork } from "./executionApi";

export function ExecutionReplyPhotoUpload({ work, reportId, revision, disabled, onBusy, onUploaded }: {
  work: ExecutionWork; reportId: string; revision: number; disabled: boolean;
  onBusy: (busy: boolean) => void; onUploaded: () => void;
}) {
  const auth = useAuth();
  const client = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [notice, setNotice] = useState("");
  const [validation, setValidation] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const receipt = useRef<{ file: File; task: VendorWorkTask; key: string } | null>(null);
  const allowed = hasFrontendPermission(auth.authorization, "procurement.vendor_work.media.upload");
  const upload = useMutation({
    mutationFn: async (selected: File) => {
      if (!receipt.current || receipt.current.file !== selected) receipt.current = { file: selected, task: await getVendorWorkDetail(work.id), key: crypto.randomUUID() };
      return uploadVendorWorkImage(receipt.current.task, selected, receipt.current.key, { reportId, expectedReportRevision: revision });
    },
    onSuccess: async () => {
      setFile(null); receipt.current = null; if (input.current) input.current.value = "";
      setNotice("Photo uploaded. Select it below and send your reply.");
      onUploaded();
      await Promise.all([client.invalidateQueries({ queryKey: executionKeys.all }), client.invalidateQueries({ queryKey: vendorWorkKeys.all })]);
    },
    onError: error => { if (error instanceof ApiError && error.status === 409) { receipt.current = null; void client.invalidateQueries({ queryKey: executionKeys.all }); } }
  });
  useEffect(() => { onBusy(upload.isPending || Boolean(file)); }, [upload.isPending, file, onBusy]);
  useEffect(() => () => onBusy(false), [onBusy]);
  if (!allowed) return null;
  return <div className="execution-report__upload"><Field id={`reply-photo-${work.id}`} label="Add reply photo" hint="JPEG, PNG or WebP. Upload one photo at a time.">{props => <Input {...props} ref={input} disabled={disabled || upload.isPending} type="file" accept="image/jpeg,image/png,image/webp" onChange={event => {
    const selected = event.target.files?.[0]; if (!selected) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(selected.type)) { setValidation("Choose a JPEG, PNG or WebP photo."); event.target.value = ""; return; }
    setValidation(""); setNotice(""); setFile(selected); upload.mutate(selected);
  }} />}</Field>
  {upload.isPending ? <p role="status">Uploading reply photo…</p> : null}{notice ? <p role="status">{notice}</p> : null}{validation ? <InlineMessage tone="error">{validation}</InlineMessage> : null}
  {upload.isError ? <><InlineMessage tone="error">{procurementError(upload.error, "Photo upload failed. Your reply is preserved.")}</InlineMessage><Button type="button" disabled={disabled} variant="secondary" onClick={() => { if (file) upload.mutate(file); }}>Retry reply photo</Button><Button type="button" variant="quiet" onClick={() => { setFile(null); receipt.current = null; upload.reset(); if (input.current) input.current.value = ""; }}>Discard reply photo</Button></> : null}
  </div>;
}
