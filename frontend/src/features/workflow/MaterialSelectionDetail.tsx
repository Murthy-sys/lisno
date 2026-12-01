import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ApiError } from "../../api/client";
import { Button } from "../../components/ui/Button";
import { Field, Textarea } from "../../components/ui/Field";
import { InlineMessage } from "../../components/ui/InlineMessage";
import { ConfiguredMaterialChoices, initialMaterialChoices, sameConfiguredMaterial, type MaterialChoices } from "./ConfiguredMaterialChoices";
import { ClientMaterialReviewRow, ClientMaterialReviewTable } from "./ClientMaterialReviewTable";
import { MaterialBrandChoice } from "./MaterialBrandChoice";
import { MaterialSelectionImage } from "./MaterialSelectionImage";
import { actOnMaterialSelectionRow, prepareMaterialSelectionRow, uploadMaterialSelectionRowImage, removeMaterialSelectionRowImage, actOnMaterialSelection, configureMaterialSelection, removeMaterialSelectionImage, initializeMaterialSelectionImages, uploadMaterialSelectionImage,
  type MaterialSelectionRowDetail, type MaterialSelectionRowPrepareCommand, type MaterialSelectionRowCommand, type MaterialSelectionCommandBase, type MaterialSelectionConfigureCommand, type MaterialSelectionDetail as Detail, type MaterialSelectionOptionId, type MaterialSelectionRound, type MaterialSelectionRoundCommand } from "./materialSelectionsApi";

const slots: readonly MaterialSelectionOptionId[] = ["option-1", "option-2"];
type PhotoUpload = { optionId: MaterialSelectionOptionId; file: File };
const photoTypes = ["image/jpeg", "image/png", "image/webp"];
const date = (value: string) => new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
const roundLabels = { draft: "Draft", published: "Awaiting Client", approved: "Approved", changes_requested: "Changes requested", withdrawn: "Withdrawn" };
interface DetailProps {
  detail: Detail; designerTable?: boolean; designerLayout?: boolean; clientTable?: boolean; canPrepare: boolean; readOnly: boolean; refreshing: boolean;
  onSaved: (next: Detail) => Promise<void>; onRefresh: () => Promise<unknown>;
}
export function MaterialSelectionDetail(props: DetailProps) {
  const { detail } = props;
  if (props.clientTable) {
    const rowBased = detail.preparationMode === "material_rows" || Boolean(detail.materialRows?.length);
    const current: ReactNode[] = [];
    const previous: ReactNode[] = [];
    function collect(rounds: MaterialSelectionRound[], materialRow?: MaterialSelectionRowDetail) {
      const state = materialRow ?? detail;
      for (const round of rounds) {
        if (round.status === "draft") continue;
        const key = JSON.stringify([materialRow?.generation, materialRow?.materialItemId, round.id]);
        const currentGeneration = materialRow ? materialRow.generation === detail.materialRowsGeneration : !rowBased;
        if (currentGeneration && round.id === state.currentRoundId) {
          current.push(<SelectionController key={key} {...props} materialRow={materialRow} />);
        } else {
          previous.push(<ClientMaterialReviewRow key={key} detail={detail} round={round}>Revision {round.number} · {roundLabels[round.status]}</ClientMaterialReviewRow>);
        }
      }
    }
    for (const row of detail.materialRows ?? []) collect(row.rounds, row);
    collect(detail.rounds);
    return <div className="material-selection-material-rows">
      {detail.issues.length > 0 && <InlineMessage tone="warning">{detail.issues.join(" ")}</InlineMessage>}
      {current.length > 0 && <ClientMaterialReviewTable label={`Materials for ${detail.lineName}`}>{current}</ClientMaterialReviewTable>}
      {previous.length > 0 && <details className="ui-expansion-panel material-selection-history"><summary className="ui-expansion-trigger">
        <svg className="material-selection-history-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M3 12a9 9 0 1 1 2.6 6.4M3 7v5h5m4-5v5l3 2" /></svg>
        Previous revisions ({previous.length})
      </summary>
        <ClientMaterialReviewTable label={`Previous revisions for ${detail.lineName}`}>{previous.reverse()}</ClientMaterialReviewTable>
      </details>}
      {!current.length && !previous.length && <p>No options have been submitted yet.</p>}
    </div>;
  }
  const configuredMaterials = detail.configuredMaterials ?? [];
  if (detail.preparationMode !== "material_rows" && !detail.materialRows?.length) return <SelectionController {...props} />;
  const rows = detail.materialRows ?? [];
  const current = rows.filter(row => row.generation === detail.materialRowsGeneration);
  const historical = rows.filter(row => row.generation !== detail.materialRowsGeneration);
  const hasGroups = current.some(row => row.materialTypeId !== undefined);
  const groups = new Map<string, MaterialSelectionRowDetail[]>();
  for (const row of current) {
    const key = row.materialTypeId ? `type:${row.materialTypeId}` : `item:${row.materialItemId}`;
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }
  const designer = props.designerTable ?? props.canPrepare;
  const inactiveHistory = designer && hasGroups ? current.filter(row => row.materialTypeId && !row.selectedForType && row.rounds.some(round => round.status !== "draft")) : [];
  const history = [...historical, ...inactiveHistory];
  function label(row: MaterialSelectionRowDetail, typeOnly = false) {
    const currentRound = row.rounds.find(round => round.id === row.currentRoundId);
    const currentDraft = row.generation === detail.materialRowsGeneration && (!currentRound || currentRound.status === "draft");
    const material = row.material ?? (currentDraft && (props.canPrepare || props.designerTable)
      ? configuredMaterials.find(item => item.id === row.materialItemId) : undefined);
    const type = material?.materialTypeName ?? "Material type unavailable";
    if (typeOnly) return type;
    const duplicates = rows.filter(other => other.generation === row.generation && (other.material?.materialTypeName ?? configuredMaterials.find(item => item.id === other.materialItemId)?.materialTypeName) === material?.materialTypeName).length > 1;
    return duplicates ? [type, material?.brandName, material?.description].filter(Boolean).join(" · ") : type;
  }
  const designerHistory = [
    ...detail.rounds.map(round => ({ round })),
    ...rows.flatMap(row => row.rounds
      .filter(round => history.includes(row) || round.id !== row.currentRoundId)
      .map(round => ({
        round, material: row.material, rowKey: JSON.stringify([row.generation, row.materialItemId]),
        action: inactiveHistory.includes(row) && round.id === row.currentRoundId && row.availableActions.includes("withdraw")
          ? <SelectionController {...props} materialRow={row} canPrepare={false} historyActionOnly /> : undefined
      })))
  ];
  return <div className="material-selection-material-rows">
    {detail.issues.length ? <InlineMessage tone="warning">{detail.issues.join(" ")}</InlineMessage> : null}
    {designer && current.length > 0 ? <table role="table" className={hasGroups ? "material-selection-table material-selection-brand-table" : "material-selection-table"} aria-label={`Materials for ${detail.lineName}`}>
      <thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">Material type</th>{hasGroups && <th role="columnheader" scope="col">Brand</th>}<th role="columnheader" scope="col">{props.designerLayout ? "Photos / Reference" : "Upload photos"}</th><th role="columnheader" scope="col">Uploaded images</th><th role="columnheader" scope="col">Action</th></tr></thead>
      <tbody role="rowgroup">{Array.from(groups, ([key, variants]) => {
        const first = variants[0]!;
        const rowKey = `${first.generation}:${key}`;
        if (!hasGroups) return <SelectionController key={rowKey} {...props} materialRow={first} tableLabel={label(first, true)} />;
        const representative = variants.find(row => row.selectedForType) ?? first;
        const typeName = configuredMaterials.find(item => item.id === representative.materialItemId)?.materialTypeName ?? "Material type unavailable";
        return <MaterialBrandChoice key={rowKey} detail={detail} variants={variants} typeName={typeName} designerLayout={props.designerLayout}
          disabled={!props.canPrepare || props.readOnly || props.refreshing} onSaved={props.onSaved} onRefresh={props.onRefresh}
          renderRow={(selected, brandCell, changing) => <SelectionController key={selected.materialItemId} {...props}
            refreshing={props.refreshing || changing} materialRow={selected} tableLabel={typeName} brandCell={brandCell} />} />;
      })}</tbody>
    </table> : current.map(row => <section key={`${row.generation}:${row.materialItemId}`} aria-label={label(row)} className="material-selection-material-row">
      <strong className="material-selection-material-name">{label(row, true)}{row.material?.brandName && <span className="material-selection-review-brand">{row.material.brandName}</span>}</strong>
      <SelectionController {...props} materialRow={row} />
    </section>)}
    {props.designerLayout ? <DesignerMaterialHistory detail={detail} entries={designerHistory} /> : history.length || detail.rounds.length ? <details className="ui-expansion-panel material-selection-history"><summary className="ui-expansion-trigger">Previous material selections</summary>
      {history.map(row => <section key={`${row.generation}:${row.materialItemId}`} aria-label={label(row)}><strong>{label(row)}</strong><SelectionController {...props} materialRow={row} readOnly={props.readOnly || !inactiveHistory.includes(row) || !row.availableActions.includes("withdraw")} canPrepare={false} /></section>)}
      {detail.rounds.map(round => <details className="ui-expansion-panel" key={round.id}><summary className="ui-expansion-trigger">Revision {round.number} · {roundLabels[round.status]}</summary><RoundView detail={detail} round={round} disabled /></details>)}
    </details> : null}
  </div>;
}
function SelectionController({ detail, materialRow, clientTable, designerLayout, historyActionOnly, tableLabel, brandCell, canPrepare, readOnly, refreshing, onSaved, onRefresh }: DetailProps & { materialRow?: MaterialSelectionRowDetail; historyActionOnly?: boolean; tableLabel?: string; brandCell?: (busy: boolean) => ReactNode }) {
  const state = materialRow ?? detail;
  const configuredMaterials = detail.configuredMaterials ?? [];
  const id = useId(); const mounted = useRef(true); const lock = useRef(false); const abort = useRef<AbortController | null>(null);
  const fileInputs = useRef<Partial<Record<MaterialSelectionOptionId, HTMLInputElement | null>>>({});
  const photoPicker = useRef<HTMLInputElement>(null);
  const [replacement, setReplacement] = useState<{ key: string; files: File[] } | null>(null);
  const [pendingFile, setPendingFile] = useState<{ optionId: MaterialSelectionOptionId; file: File } | null>(null);
  const [busy, setBusy] = useState(false); const [progress, setProgress] = useState<number>(); const [error, setError] = useState("");
  const [notice, setNotice] = useState(""); const [reason, setReason] = useState(""); const [chosen, setChosen] = useState<MaterialSelectionOptionId | null>(null);
  const [readyImages, setReadyImages] = useState<Record<string, boolean>>({});
  const [retry, setRetry] = useState<(() => Promise<Detail>) | null>(null); const [conflict, setConflict] = useState(false);
  const round = state.rounds.find(value => value.id === state.currentRoundId);
  const configured = !materialRow && detail.preparationMode === "configured";
  const needsRowPreparation = Boolean(materialRow?.availableActions.includes("prepare") && (!materialRow.availableActions.includes("upload_image") || round?.status !== "draft" || round.optionMode !== "material_pair"));
  const choiceKey = `${state.currentRoundId ?? "new"}:${state.version}:${materialRow?.sourceToken ?? detail.preparationSourceToken ?? ""}`;
  const [localChoices, setLocalChoices] = useState<{ key: string; choices: MaterialChoices } | null>(null);
  const [confirmations, setConfirmations] = useState<Record<string, boolean>>({});
  const choices = localChoices?.key === choiceKey ? localChoices.choices : initialMaterialChoices(configuredMaterials, round?.options);
  const selectedRows = slots.map(slot => configuredMaterials.find(row => row.id === choices[slot] && row.selectable));
  const validChoices = selectedRows.every(Boolean) && choices["option-1"] !== choices["option-2"];
  const matches = (slot: MaterialSelectionOptionId) => round?.optionMode === "configured" && detail.availableActions.includes("upload_image") && sameConfiguredMaterial(round.options.find(option => option.id === slot)?.configuredMaterial, configuredMaterials.find(row => row.id === choices[slot]));
  const confirmationKey = (slot: MaterialSelectionOptionId) => JSON.stringify([choiceKey, slot, choices[slot], round?.options.find(option => option.id === slot)?.image?.id]);
  const needsConfiguration = configured && (!slots.every(matches) || !detail.availableActions.includes("upload_image"));
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; abort.current?.abort(); }; }, []);
  useEffect(() => { setChosen(null); setReason(""); setReadyImages({}); }, [state.currentRoundId]);
  useEffect(() => { setChosen(null); }, [state.version, state.sourceToken]);
  const disabled = busy || refreshing || readOnly || conflict || Boolean(retry) || !(state.sourceToken || configured && detail.preparationSourceToken);
  const allowed = (action: Detail["availableActions"][number] | "prepare") => (state.availableActions as readonly string[]).includes(action);
  const commandBase = (): MaterialSelectionCommandBase => ({ expectedVersion: state.version, sourceToken: state.sourceToken!, idempotencyKey: crypto.randomUUID() });

  async function execute(run: () => Promise<Detail>) {
    if (lock.current) return; lock.current = true; setBusy(true); setError(""); setNotice("");
    try {
      const next = await run(); if (!mounted.current) return;
      setRetry(null); setConflict(false); setPendingFile(null); setChosen(null); setReason("");
      setNotice("Material selection saved."); await onSaved(next);
    } catch (cause) {
      if (!mounted.current) return;
      if (!(cause instanceof ApiError) || cause.status === 0 || cause.status >= 500 || cause.status === 408) {
        setRetry(() => run); setError("The result could not be confirmed. Retry the same action before making another change.");
      } else {
        setRetry(null); setConflict(cause.status === 409 || [401, 403, 404].includes(cause.status));
        setError(cause.message); await onRefresh();
      }
    } finally { lock.current = false; if (mounted.current) { setBusy(false); setProgress(undefined); } }
  }
  function act(action: MaterialSelectionRoundCommand["action"]) {
    if (disabled || !round || !allowed(action)) return;
    if (["request_changes", "withdraw", "revise"].includes(action) && !reason.trim()) { setError("Enter a reason before continuing."); return; }
    if (action === "approve" && (!chosen || !imagesReady)) return;
    const command: MaterialSelectionRoundCommand = { ...commandBase(), action, ...(action === "approve" ? { optionId: chosen! } : {}), ...(reason.trim() ? { note: reason.trim() } : {}) };
    void execute(() => materialRow ? actOnMaterialSelectionRow(detail.projectId, detail.id, materialRow.materialItemId, round.id, { ...command, generation: materialRow.generation }) : actOnMaterialSelection(detail.projectId, detail.id, round.id, command));
  }
  function configurationCommand(replacing?: MaterialSelectionOptionId): MaterialSelectionConfigureCommand | null {
    if (!validChoices || !detail.preparationSourceToken || !allowed("configure_materials")) return null;
    for (const slot of slots) {
      const saved = round?.options.find(option => option.id === slot);
      if (saved?.image && !matches(slot) && replacing !== slot && !confirmations[confirmationKey(slot)]) {
        setError(`Confirm the existing image for option ${slot === "option-1" ? "1" : "2"}, or remove it before continuing.`); return null;
      }
    }
    return { expectedVersion: state.version, sourceToken: detail.preparationSourceToken, idempotencyKey: crypto.randomUUID(), options: slots.map(slot => {
      const image = round?.options.find(option => option.id === slot)?.image;
      return { id: slot, materialItemId: choices[slot], ...(image && replacing !== slot && confirmations[confirmationKey(slot)] ? { retainImageId: image.id } : {}) };
    }) };
  }
  function confirmImages() {
    if (disabled) return;
    if (materialRow) {
      const command = rowPreparationCommand();
      if (command) void execute(() => prepareMaterialSelectionRow(detail.projectId, detail.id, materialRow.materialItemId, command));
      return;
    }
    const command = configurationCommand(); if (!command) return;
    void execute(() => configureMaterialSelection(detail.projectId, detail.id, command));
  }
  function rowPreparationCommand(replacing: MaterialSelectionOptionId[] = []): MaterialSelectionRowPrepareCommand | null {
    if (!materialRow?.material || !materialRow.sourceToken || !allowed("prepare")) return null;
    const retained = [];
    for (const slot of slots) {
      const image = round?.options.find(option => option.id === slot)?.image;
      if (!image || replacing.includes(slot)) continue;
      if (!confirmations[confirmationKey(slot)]) { setError(`Confirm the existing image for option ${slot === "option-1" ? "1" : "2"}, or remove it before continuing.`); return null; }
      retained.push({ optionId: slot, imageId: image.id });
    }
    return { ...commandBase(), generation: materialRow.generation, retainImages: retained };
  }
  function uploadRow(uploads: PhotoUpload[]) {
    if (!materialRow || disabled || !uploads.length) return;
    const prepareCommand = needsRowPreparation ? rowPreparationCommand(uploads.map(upload => upload.optionId)) : null;
    if (needsRowPreparation && !prepareCommand) return;
    setReplacement(null);
    const intended = materialRow;
    let response: Detail | undefined = needsRowPreparation ? undefined : detail;
    let roundId = intended.currentRoundId;
    let completed = 0;
    let uploadCommand: MaterialSelectionRowCommand | undefined;
    void execute(async () => {
      response ??= await prepareMaterialSelectionRow(detail.projectId, detail.id, intended.materialItemId, prepareCommand!);
      while (completed < uploads.length) {
        if (!mounted.current) throw new DOMException("Selection screen closed", "AbortError");
        const row = response.materialRows?.find(value => value.materialItemId === intended.materialItemId && value.generation === intended.generation);
        const draft = row?.rounds.find(value => value.id === row.currentRoundId);
        const sameMaterial = (value: typeof intended.material) => Boolean(value && intended.material && sameConfiguredMaterial(value, { ...intended.material, selectable: true, issues: [] }));
        if (!row || !draft || draft.status !== "draft" || draft.optionMode !== "material_pair" || !row.sourceToken ||
          !row.availableActions.includes("upload_image") || row.sourceToken !== intended.sourceToken ||
          response.materialRowsGeneration !== intended.generation || row.version !== intended.version + (prepareCommand ? 1 : 0) + completed ||
          !sameMaterial(row.material) || roundId && draft.id !== roundId || draft.options.length !== 2 ||
          !slots.every(slot => { const option = draft.options.find(value => value.id === slot); return option?.materialItemId === intended.materialItemId && sameMaterial(option.configuredMaterial ?? null); })) {
          throw new ApiError(409, "MATERIAL_SELECTION_DRAFT_CHANGED", "The material row changed. Review the latest material before retrying this image.");
        }
        roundId = draft.id;
        uploadCommand ??= { expectedVersion: row.version, sourceToken: row.sourceToken, generation: row.generation, idempotencyKey: crypto.randomUUID() };
        const { optionId, file } = uploads[completed]!;
        const controller = new AbortController();
        abort.current = controller;
        response = await uploadMaterialSelectionRowImage(detail.projectId, detail.id, row.materialItemId, draft.id, optionId, uploadCommand, file, controller.signal, value => { if (mounted.current) setProgress(value); });
        completed += 1;
        uploadCommand = undefined;
        if (completed < uploads.length && mounted.current) await onSaved(response);
      }
      return response;
    });
  }
  function choosePhotos(files: File[]) {
    if (disabled || !files.length) return;
    setReplacement(null);
    setNotice("");
    if (files.length > slots.length) { setError("Choose up to two photos."); return; }
    if (files.some(file => !photoTypes.includes(file.type))) { setError("Choose a JPEG, PNG or WebP image."); return; }
    setError("");
    const empty = slots.filter(slot => !round?.options.find(option => option.id === slot)?.image);
    if (files.length > empty.length) { setReplacement({ key: choiceKey, files }); return; }
    uploadRow(files.map((file, index) => ({ optionId: empty[index]!, file })));
  }
  function upload(optionId: MaterialSelectionOptionId, file: File | undefined) {
    if (!file || disabled || !(allowed("upload_image") || allowed("initialize_images") || allowed("configure_materials") || allowed("prepare"))) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) { setError("Choose a JPEG, PNG or WebP image."); return; }
    setPendingFile({ optionId, file });
    if (materialRow) { uploadRow([{ optionId, file }]); return; }
    const configureCommand = configured && needsConfiguration ? configurationCommand(optionId) : null;
    if (configured && (!validChoices || needsConfiguration && !configureCommand)) return;
    const intendedMaterials = selectedRows.map(row => row ? { ...row } : undefined);
    const intendedRoundId = state.currentRoundId;
    const initializeCommand = commandBase();
    let initialized: Detail | undefined = configured ? !needsConfiguration ? detail : undefined : round?.optionMode === "image_only" && !allowed("initialize_images") ? detail : undefined;
    let uploadCommand: MaterialSelectionCommandBase | undefined;
    void execute(async () => {
      // Reuse the exact binding/initialization and upload commands when a result is uncertain.
      initialized ??= configureCommand ? await configureMaterialSelection(detail.projectId, detail.id, configureCommand) : await initializeMaterialSelectionImages(detail.projectId, detail.id, initializeCommand);
      if (!mounted.current) throw new DOMException("Selection screen closed", "AbortError");
      const draft = initialized.rounds.find(value => value.id === initialized!.currentRoundId);
      if (!draft || draft.status !== "draft" || draft.optionMode !== (configured ? "configured" : "image_only") || !initialized.sourceToken || !initialized.availableActions.includes("upload_image")) {
        throw new ApiError(409, "MATERIAL_SELECTION_DRAFT_CHANGED", "Refresh this selection before uploading.");
      }
      // A configure replay returns current state, which another tab may have changed.
      // Never attach the retained file to a different binding or a later revision.
      if (configureCommand && (initialized.version !== configureCommand.expectedVersion + 1 ||
        initialized.preparationSourceToken !== configureCommand.sourceToken ||
        intendedRoundId && draft.id !== intendedRoundId || draft.options.length !== 2 ||
        !configureCommand.options.every((option, index) => {
          const saved = draft.options.find(value => value.id === option.id);
          return saved?.materialItemId === option.materialItemId && sameConfiguredMaterial(saved.configuredMaterial, intendedMaterials[index]);
        }))) {
        throw new ApiError(409, "MATERIAL_SELECTION_DRAFT_CHANGED", "The material options changed. Review the latest materials before retrying this image.");
      }
      uploadCommand ??= { expectedVersion: initialized.version, sourceToken: initialized.sourceToken, idempotencyKey: crypto.randomUUID() };
      const controller = new AbortController(); abort.current = controller;
      return uploadMaterialSelectionImage(detail.projectId, detail.id, draft.id, optionId, uploadCommand, file, controller.signal, value => { if (mounted.current) setProgress(value); });
    });
  }
  function removeImage(optionId: MaterialSelectionOptionId) {
    if (disabled || !round || !allowed("remove_image")) return;
    const command = commandBase();
    void execute(() => materialRow ? removeMaterialSelectionRowImage(detail.projectId, detail.id, materialRow.materialItemId, round.id, optionId, { ...command, generation: materialRow.generation }) : removeMaterialSelectionImage(detail.projectId, detail.id, round.id, optionId, command));
  }
  const imagesReady = Boolean(round && round.options.length === 2 && round.options.every(option => option.image && readyImages[`${round.id}:${option.image.id}`]));
  const completePair = Boolean(round && round.options.length === 2 && round.options.every(option => option.image) &&
    (round.optionMode === "material_pair" && round.options.every(option => option.materialItemId === materialRow?.materialItemId && option.configuredMaterial) || round.optionMode === "image_only" || round.options.every(option => round.optionMode === "configured" ? option.configuredMaterial : option.material) && new Set(round.options.map(option => option.materialItemId)).size === 2));
  const showEditor = canPrepare && !readOnly && (configured || Boolean(materialRow) || allowed("initialize_images") || allowed("upload_image")) && (!round || round.status === "draft");
  const needsReason = ["request_changes", "withdraw", "revise"].some(action => allowed(action as Detail["availableActions"][number]));

  function draftThumbnail(optionId: MaterialSelectionOptionId, index: number) {
    const image = round?.options.find(option => option.id === optionId)?.image;
    if (!round || !image) return null;
    const key = `${round.id}:${image.id}`;
    const removeLabel = `Remove image for option ${index + 1}`;
    return <div key={optionId} className="material-selection-draft-thumbnail">
      <MaterialSelectionImage projectId={detail.projectId} selectionId={detail.id} image={image}
        alt={`Option ${index + 1} material`} onReady={ready => setReadyImages(current => current[key] === ready ? current : { ...current, [key]: ready })} />
      {showEditor && allowed("remove_image") && <button type="button" className="material-selection-photo-delete"
        aria-label={removeLabel} title={removeLabel} disabled={disabled} onClick={() => removeImage(optionId)}>
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
          <path d="M2 4.5h12M5.5 4.5V2.25h5V4.5M4 4.5l.75 9.25h6.5L12 4.5M6.75 6.75v4.5m2.5-4.5v4.5" />
        </svg>
      </button>}
    </div>;
  }
  const photoUploadDisabled = disabled || !(allowed("prepare") || allowed("upload_image"));
  const replaceFiles = replacement?.key === choiceKey ? replacement.files : null;
  const canSend = completePair && allowed("publish") && (tableLabel !== undefined || imagesReady) &&
    !needsRowPreparation && !(configured && needsConfiguration) && !replaceFiles;
  const sendButton = <Button className={designerLayout ? "material-selection-send" : undefined} size="compact" disabled={disabled || !canSend} onClick={() => act("publish")}>Send to Client</Button>;
  const feedback = <>
    {conflict ? <div role="alert"><p>This selection changed. Load the latest details before continuing.</p><Button variant="secondary" disabled={busy || refreshing} onClick={() => { setConflict(false); setError(""); setChosen(null); }}>Use latest details</Button></div> : null}
    {error ? <InlineMessage tone="error" role="alert">{error}</InlineMessage> : null}
    {retry ? <Button variant="secondary" busy={busy} disabled={refreshing || readOnly} onClick={() => void execute(retry)}>Retry saved action</Button> : null}
    {notice ? <p role="status">{notice}</p> : null}
  </>;
  if (clientTable && round) {
    const canApprove = !readOnly && round.status === "published" && allowed("approve");
    return <ClientMaterialReviewRow detail={detail} round={round} chosen={chosen} choose={canApprove ? setChosen : undefined} disabled={disabled}
      onReady={(imageId, ready) => setReadyImages(current => current[`${round.id}:${imageId}`] === ready ? current : { ...current, [`${round.id}:${imageId}`]: ready })}>
      {materialRow && state.issues.length > 0 && <InlineMessage tone="warning">{state.issues.join(" ")}</InlineMessage>}
      <div className="material-selection-client-actions" aria-busy={busy || undefined}>
        {canApprove
          ? <Button size="compact" aria-label="Approve selected material" disabled={disabled || !chosen || !imagesReady} onClick={() => act("approve")}>Approve</Button>
          : <span>{roundLabels[round.status]}</span>}
        {feedback}
      </div>
    </ClientMaterialReviewRow>;
  }
  const secondaryActions = !readOnly && needsReason ? <details className="ui-expansion-panel material-selection-secondary"><summary className="ui-expansion-trigger">{designerLayout && tableLabel !== undefined ? <><span aria-hidden="true">⋮</span><span className="sr-only">More actions</span></> : "More actions"}</summary>
    <Field id={`${id}-reason`} label="Reason" hint={allowed("request_changes") && !allowed("withdraw") && !allowed("revise") ? "Explain what you would like changed." : "Explain why these options need to be withdrawn or revised."}>{props => <Textarea {...props} maxLength={2000} disabled={disabled} value={reason} onChange={event => setReason(event.target.value)} />}</Field>
    <div className="material-selection-actions">
      {allowed("request_changes") ? <Button variant="secondary" disabled={disabled} onClick={() => act("request_changes")}>Request changes</Button> : null}
      {allowed("withdraw") ? <Button variant="secondary" disabled={disabled} onClick={() => act("withdraw")}>Withdraw options</Button> : null}
      {allowed("revise") ? <Button variant="secondary" disabled={disabled} onClick={() => act("revise")}>Start new revision</Button> : null}
    </div></details> : null;
  if (historyActionOnly) return <>{secondaryActions}{feedback}</>;
  const actions = <div className="material-selection-detail" aria-busy={busy || undefined}>
    {state.issues.length ? <InlineMessage tone="warning"><ul>{state.issues.map((issue, index) => <li key={index}>{issue}</li>)}</ul></InlineMessage> : null}
    {showEditor && tableLabel !== undefined ? <>
      <input type="file" hidden multiple accept={photoTypes.join(",")} ref={photoPicker} aria-label="Choose photos" disabled={photoUploadDisabled}
        onChange={event => { choosePhotos(Array.from(event.target.files ?? [])); event.target.value = ""; }} />
      <Button variant="secondary" size="compact" className="material-selection-upload" disabled={photoUploadDisabled} onClick={() => photoPicker.current?.click()}>Upload photos</Button>
      {replaceFiles ? <div className="material-selection-actions">
        {replaceFiles.length === 2
          ? <Button variant="secondary" size="compact" disabled={disabled} onClick={() => uploadRow(slots.map((optionId, index) => ({ optionId, file: replaceFiles[index]! })))}>Replace both photos</Button>
          : slots.map((optionId, index) => <Button key={optionId} variant="secondary" size="compact" disabled={disabled} onClick={() => uploadRow([{ optionId, file: replaceFiles[0]! }])}>Replace option {index + 1}</Button>)}
        <Button variant="secondary" size="compact" onClick={() => setReplacement(null)}>Cancel</Button>
      </div> : null}
      {needsRowPreparation && round?.options.some(option => option.image) ? <>
        {round.options.filter(option => option.image).map(option => <label key={option.id} className="material-selection-material-choice">
          <input type="checkbox" disabled={disabled} checked={Boolean(confirmations[confirmationKey(option.id)])} onChange={event => setConfirmations(current => ({ ...current, [confirmationKey(option.id)]: event.target.checked }))} />
          Confirm option {option.id === "option-1" ? "1" : "2"} for {tableLabel}
        </label>)}
        <Button variant="secondary" size="compact" disabled={photoUploadDisabled} onClick={confirmImages}>Confirm image materials</Button>
      </> : null}
    </> : showEditor ? <>
      {configured ? <ConfiguredMaterialChoices rows={configuredMaterials} choices={choices} disabled={disabled || !allowed("configure_materials")} onChange={next => { setLocalChoices({ key: choiceKey, choices: next }); setConfirmations({}); setError(""); }} /> : null}
      <div className="material-selection-primary"><div className="material-selection-options">
        {slots.map((optionId, index) => {
          const saved = round?.options.find(value => value.id === optionId);
          const selectedMaterial = selectedRows[index];
          const unconfirmedImage = Boolean(saved?.image && (configured && !matches(optionId) || materialRow && needsRowPreparation));
          return <fieldset key={optionId} disabled={disabled} className="material-selection-option"><legend className="sr-only">Image option {index + 1}</legend>
            {configured ? selectedMaterial ? <strong className="material-selection-material-name">{selectedMaterial.description}</strong> : <p>Choose a selectable material for this option.</p> : null}
            <div className="material-selection-option-controls">
              <input ref={element => { fileInputs.current[optionId] = element; }} className="material-selection-file-input" type="file" tabIndex={-1} aria-label={`${saved?.image ? "Replace" : "Upload"} image for option ${index + 1}`} accept="image/jpeg,image/png,image/webp" disabled={disabled || Boolean(materialRow && !allowed("prepare") && !allowed("upload_image")) || configured && (!validChoices || !allowed("configure_materials") && !allowed("upload_image"))} onChange={event => { upload(optionId, event.target.files?.[0]); event.target.value = ""; }} />
              <Button variant="secondary" size="compact" disabled={disabled || Boolean(materialRow && !allowed("prepare") && !allowed("upload_image")) || configured && (!validChoices || !allowed("configure_materials") && !allowed("upload_image"))} onClick={() => fileInputs.current[optionId]?.click()}>Upload Option {index + 1}</Button>
              {tableLabel === undefined ? draftThumbnail(optionId, index) : null}
            </div>
            {unconfirmedImage ? <p className="material-selection-unlinked">Existing image is not confirmed for this material.</p> : null}
            {unconfirmedImage && (selectedMaterial || materialRow?.material) ? <label className="material-selection-material-choice"><input type="checkbox" disabled={disabled} checked={Boolean(confirmations[confirmationKey(optionId)])} onChange={event => setConfirmations(current => ({ ...current, [confirmationKey(optionId)]: event.target.checked }))} />Confirm this image for {materialRow?.material?.materialTypeName ?? selectedMaterial?.description}</label> : null}
          </fieldset>;
        })}
      </div>
      <div className="material-selection-primary-action">{sendButton}</div></div>
      {(configured && needsConfiguration || needsRowPreparation) && round?.options.some(option => option.image) ? <Button variant="secondary" size="compact" disabled={disabled || (materialRow ? !allowed("prepare") || !materialRow.material : !validChoices || !allowed("configure_materials"))} onClick={confirmImages}>Confirm image materials</Button> : null}
    </> : tableLabel !== undefined ? null : round ? <div className="material-selection-primary"><RoundView detail={detail} round={round} chosen={chosen} choose={allowed("approve") && !readOnly ? setChosen : undefined} disabled={disabled}
      onReady={(imageId, ready) => setReadyImages(current => current[`${round.id}:${imageId}`] === ready ? current : { ...current, [`${round.id}:${imageId}`]: ready })} />
      {allowed("approve") && !readOnly ? <div className="material-selection-primary-action"><Button size="compact" aria-label="Approve selected material" disabled={disabled || !chosen || !imagesReady} onClick={() => act("approve")}>Approve</Button></div> : null}
    </div> : <p>No options have been submitted yet.</p>}
    {designerLayout && tableLabel !== undefined ? null : secondaryActions}
    {progress !== undefined ? <p role="status">Uploading image: {progress}%</p> : null}
    {pendingFile && !busy && !retry && !conflict ? <p>Image retained: {pendingFile.file.name} {(allowed("upload_image") || allowed("initialize_images") || allowed("configure_materials") || allowed("prepare")) ? <Button variant="secondary" disabled={disabled} onClick={() => upload(pendingFile.optionId, pendingFile.file)}>Retry image upload</Button> : null}</p> : null}
    {feedback}
    {designerLayout && !materialRow ? <DesignerMaterialHistory detail={detail} entries={state.rounds.filter(value => value.id !== state.currentRoundId).map(round => ({ round }))} /> : !designerLayout && state.rounds.some(value => value.id !== state.currentRoundId) ? <details className="ui-expansion-panel material-selection-history"><summary className="ui-expansion-trigger">Previous revisions ({state.rounds.filter(value => value.id !== state.currentRoundId).length})</summary>
      {state.rounds.filter(value => value.id !== state.currentRoundId).slice().reverse().map(value => <details className="ui-expansion-panel" key={value.id}><summary className="ui-expansion-trigger">Revision {value.number} · {roundLabels[value.status]}</summary><RoundView detail={detail} round={value} disabled /></details>)}
    </details> : null}
  </div>;
  if (tableLabel === undefined) return actions;
  return <tr role="row">
    <th role="rowheader" scope="row"><span className="material-selection-type-label">{designerLayout && <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="m12 3 9 5-9 5-9-5 9-5ZM3 12l9 5 9-5M3 16l9 5 9-5" /></svg>}{tableLabel}</span></th>
    {brandCell && <td role="cell" data-label="Brand">{brandCell(busy || Boolean(retry) || conflict)}</td>}
    <td role="cell" data-label="Photos / Reference">{actions}</td>
    <td role="cell" data-label="Uploaded images">{round && !showEditor ? <RoundView detail={detail} round={round} disabled /> :
      <div className="material-selection-table-thumbnails">{designerLayout && !round?.options.some(option => option.image)
        ? <span className="material-selection-empty-images">No images yet</span>
        : slots.map(draftThumbnail)}</div>}</td>
    <td role="cell" data-label="Action"><div className="material-selection-row-actions">{showEditor ? sendButton : round ? roundLabels[round.status] : null}{designerLayout ? secondaryActions : null}</div></td>
  </tr>;
}

function RoundView({ detail, round, chosen, choose, disabled, onReady }: {
  detail: Detail; round: MaterialSelectionRound; chosen?: MaterialSelectionOptionId | null;
  choose?: (id: MaterialSelectionOptionId) => void; disabled: boolean; onReady?: (imageId: string, ready: boolean) => void;
}) {
  const id = useId();
  return <section className="material-selection-round" aria-label={`Revision ${round.number}`}>
    <fieldset className="material-selection-comparison"><legend className="sr-only">{choose ? "Choose one material" : "Material options"}</legend>
      <div className="material-selection-options">{round.options.map((option, index) => <article className="material-selection-option" key={option.id}>
        <strong className="material-selection-material-name">{round.optionMode === "material_pair" ? `Option ${index + 1}` : option.configuredMaterial?.description ?? option.material?.description ?? (round.optionMode === "catalogue" ? "Material unavailable" : `Option ${index + 1}`)}{round.selectedOptionId === option.id ? " · Approved material" : ""}</strong>
        <div className="material-selection-option-controls">
          {choose ? <label className="material-selection-choice"><input type="radio" name={`${id}-choice`} disabled={disabled} checked={chosen === option.id} onChange={() => choose(option.id)} /><span className="sr-only">Select option {index + 1}{option.configuredMaterial || option.material ? `: ${(option.configuredMaterial ?? option.material)!.description}` : ""}</span></label> : null}
          {option.image ? <MaterialSelectionImage projectId={detail.projectId} selectionId={detail.id} image={option.image} alt={`Option ${index + 1} material`} onReady={ready => onReady?.(option.image!.id, ready)} /> : <p>Image not provided.</p>}
        </div>
        {option.note ? <p>{option.note}</p> : null}
      </article>)}</div>
    </fieldset>
    <details className="ui-expansion-panel material-selection-round-details"><summary className="ui-expansion-trigger">Details</summary>
      <RecordedRoundDetails round={round} />
    </details>
  </section>;
}

function RecordedRoundDetails({ round }: { round: MaterialSelectionRound }) {
  return <>
    <p>Revision {round.number} · {roundLabels[round.status]}{round.submittedAt ? ` · Sent ${date(round.submittedAt)}` : ""}</p>
      {round.approvedAt ? <p>Approved {date(round.approvedAt)}</p> : null}
      {round.decisionNote ? <p><strong>Decision note:</strong> {round.decisionNote}</p> : null}
      {round.options.map(option => option.configuredMaterial || option.material ? <p key={option.id}>{(option.configuredMaterial ?? option.material)!.description} · {(option.configuredMaterial ?? option.material)!.brandName} · {(option.configuredMaterial ?? option.material)!.materialTypeName} · Pack size: {(option.configuredMaterial ?? option.material)!.packSize ?? "Not set"}{option.configuredMaterial ? ` · MOQ: ${option.configuredMaterial.minimumOrderQuantity ?? "Not set"}` : ""}</p> : null)}
  </>;
}

type HistoryEntry = {
  round: MaterialSelectionRound;
  material?: MaterialSelectionRowDetail["material"];
  rowKey?: string;
  action?: ReactNode;
};

function DesignerMaterialHistory({ detail, entries }: { detail: Detail; entries: HistoryEntry[] }) {
  if (!entries.length) return null;
  const rounds = new Map<string, HistoryEntry[]>();
  for (const entry of entries) {
    const group = rounds.get(entry.round.id);
    if (group) group.push(entry);
    else rounds.set(entry.round.id, [entry]);
  }
  const timestamp = (round: MaterialSelectionRound) => round.submittedAt ?? round.createdAt;
  const sorted = [...rounds.values()].sort(([a], [b]) =>
    (Date.parse(timestamp(b!.round)) || 0) - (Date.parse(timestamp(a!.round)) || 0) || b!.round.number - a!.round.number);
  return <details className="ui-expansion-panel material-selection-history designer-material-history">
    <summary className="ui-expansion-trigger">
      <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M3 12a9 9 0 1 1 2.6 6.4M3 7v5h5m4-5v5l3 2" /></svg>
      Previous material selections <span className="material-selection-revision-count">{rounds.size} {rounds.size === 1 ? "revision" : "revisions"}</span>
    </summary>
    <div className="designer-material-history__list">{sorted.map((group, index) => {
      const { round } = group[0]!;
      const recordedAt = timestamp(round);
      return <article key={round.id} className="designer-material-history__card" aria-label={`Revision ${round.number}`}>
        <header>
          <strong>Revision {round.number}</strong>
          {index === 0 && <span className="material-selection-revision-count">Latest</span>}
          {Number.isFinite(Date.parse(recordedAt)) && <time dateTime={recordedAt}>{date(recordedAt)}</time>}
          <span className="designer-material-history__status" data-approved={round.status === "approved"}>{roundLabels[round.status]}</span>
        </header>
        {group.map(({ round: rowRound, material, rowKey, action: rowAction }) => {
          const recorded = rowRound.optionMode === "material_pair"
            ? rowRound.options.find(option => option.configuredMaterial)?.configuredMaterial ?? material
            : material;
          return <div key={rowKey ?? rowRound.id} className="designer-material-history__row">
            <div className="designer-material-history__identity">
              <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m12 3 9 5-9 5-9-5 9-5ZM3 12l9 5 9-5M3 16l9 5 9-5" /></svg>
              <div><strong>{recorded?.materialTypeName ?? detail.lineName}</strong>{recorded?.brandName && <p>Brand: {recorded.brandName}</p>}</div>
            </div>
            <div className="designer-material-history__photos">{rowRound.options.map((option, optionIndex) => {
              const approved = rowRound.status === "approved" && rowRound.selectedOptionId === option.id;
              return <figure key={option.id} data-approved={approved}>
                {option.image ? <MaterialSelectionImage projectId={detail.projectId} selectionId={detail.id} image={option.image} alt={`Option ${optionIndex + 1} material`} /> : <p>Image not provided.</p>}
                <figcaption>Option {optionIndex + 1}{approved && <span className="material-selection-revision-count">Approved material</span>}</figcaption>
              </figure>;
            })}</div>
            <details className="designer-material-history__details">
              <summary className="ui-button ui-button--secondary">View details</summary>
              <RecordedRoundDetails round={rowRound} />
            </details>
            {rowAction && <div className="designer-material-history__actions">{rowAction}</div>}
          </div>;
        })}
      </article>;
    })}</div>
  </details>;
}
