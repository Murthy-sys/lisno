import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState, type FormEvent, type RefObject } from "react";

import { ApiError } from "../../api/client";
import type { ProjectProcurementItem, ProcurementVendorReference } from "../../api/types";
import { Button } from "../../components/ui/Button";
import { ContextPanel } from "../../components/ui/ContextPanel";
import { Field, Input, Select } from "../../components/ui/Field";
import { InlineMessage } from "../../components/ui/InlineMessage";
import { formatPaise } from "../finance/ProjectFinancePanel";
import { dashboardKeys } from "../admin/dashboard/superAdminDashboardApi";
import { projectStatusKeys } from "../project-status/projectStatusApi";
import {
  createProjectProcurementItem,
  getProjectProcurementItem,
  getProcurementUomOptions,
  MAX_PROCUREMENT_ORDER_QUANTITY_MILLIUNITS,
  MAX_PROCUREMENT_ITEM_PRICE_PAISE,
  projectProcurementKeys,
  updateProjectProcurementItem,
  type ProjectProcurementItemInput,
  type ProcurementParentSource,
  type ProcurementParentOption,
  sameProcurementParent
} from "./projectProcurementApi";
import { procurementError, rupeesToPaise } from "./procurementPresentation";
import { ProcurementVendorField } from "./ProcurementVendorField";
import { procurementKeys } from "./procurementApi";
import { purchaseOrderKeys } from "./purchaseOrderApi";
import { useMaterialSignoff } from "../material-signoff/MaterialSignoffSection";

interface Props {
  projectId: string;
  projectName: string;
  item: ProjectProcurementItem | null;
  onClose: () => void;
  onSaved: (item: ProjectProcurementItem) => void;
  returnFocusRef: RefObject<HTMLElement | null>;
  fallbackFocusRef: RefObject<HTMLElement | null>;
  source?: ProcurementParentSource;
  assignmentOptions?: ProcurementParentOption[];
  currentEstimate?: Pick<ProcurementParentSource, "estimateId" | "estimateVersion">;
  parentLabel?: string;
  sourceStale?: boolean;
}

function draftFor(item: ProjectProcurementItem | null) {
  return {
    materialSignoffItemKey: item?.materialSignoffItemKey ?? "",
    itemName: item?.itemName ?? "",
    brand: item?.brand ?? "",
    uomId: item?.uom.id ?? "",
    quantity: item?.plannedOrderQuantityMilliUnits == null ? "" : String(item.plannedOrderQuantityMilliUnits / 1000),
    allocation: item?.allocatedWorkPaise == null ? "" : `${Math.floor(item.allocatedWorkPaise / 100)}.${String(item.allocatedWorkPaise % 100).padStart(2, "0")}`,
    price: item ? `${Math.floor(item.pricePaise / 100)}.${String(item.pricePaise % 100).padStart(2, "0")}` : ""
  };
}

export function parsePlannedOrderQuantity(value: string, decimalScale: number): number | null {
  const match = /^(\d+)(?:\.(\d+))?$/u.exec(value.trim());
  if (!match || !Number.isInteger(decimalScale) || decimalScale < 0 || decimalScale > 3) return null;
  const fraction = match[2] ?? "";
  if (fraction.length > decimalScale) return null;
  const milliUnits = Number(match[1]) * 1000 + Number(fraction.padEnd(3, "0"));
  return Number.isSafeInteger(milliUnits) && milliUnits > 0 && milliUnits <= MAX_PROCUREMENT_ORDER_QUANTITY_MILLIUNITS ? milliUnits : null;
}

export function ProjectProcurementItemEditor({ projectId, projectName, item, onClose, onSaved, returnFocusRef, fallbackFocusRef, source, assignmentOptions, currentEstimate, parentLabel, sourceStale = false }: Props) {
  const queryClient = useQueryClient();
  const [baseItem, setBaseItem] = useState(item);
  const [draft, setDraft] = useState(() => draftFor(item));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [vendor, setVendor] = useState<ProcurementVendorReference | null>(item?.vendor ?? null);
  const [vendorBusy, setVendorBusy] = useState(false);
  const [vendorUnresolved, setVendorUnresolved] = useState(false);
  const [vendorFieldRevision, setVendorFieldRevision] = useState(0);
  const [assignment, setAssignment] = useState<ProcurementParentSource | null>(null);
  const zeroValueSource = Boolean(baseItem?.estimateSource && currentEstimate && baseItem.estimateSource.estimateId === currentEstimate.estimateId
    && baseItem.estimateSource.estimateVersion === currentEstimate.estimateVersion
    && assignmentOptions && !assignmentOptions.some((option) => sameProcurementParent(baseItem.estimateSource, option)));
  const firstField = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const initialDraft = draftFor(baseItem);
  const dirty = Boolean(assignment) || vendorUnresolved || (vendor?.id ?? null) !== (baseItem?.vendor?.id ?? null)
    || Object.keys(draft).some((key) => draft[key as keyof typeof draft] !== initialDraft[key as keyof typeof draft]);
  const uoms = useQuery({
    queryKey: projectProcurementKeys.uoms,
    queryFn: getProcurementUomOptions,
    staleTime: 60_000
  });
  const estimateLineKey = (source ?? assignment ?? baseItem?.estimateSource)?.sourceLineItemKey;
  const materials = useMaterialSignoff(projectId, Boolean(estimateLineKey));
  const signOffItems = materials.data?.items.filter(row => !row.manual && row.sourceLineItemKey === estimateLineKey) ?? [];
  const approvedMaterials = signOffItems.flatMap(row => row.status === "approved_for_procurement" && row.proposal
    ? [{ key: row.key, unit: row.unit, proposal: row.proposal }] : []);
  const save = useMutation({
    mutationFn: (input: ProjectProcurementItemInput & Partial<ProcurementParentSource>) => baseItem
      ? updateProjectProcurementItem(projectId, baseItem.id, { ...input, expectedVersion: baseItem.version })
      : createProjectProcurementItem(projectId, input as ProjectProcurementItemInput & ProcurementParentSource),
    onSuccess: async (saved) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: projectProcurementKeys.lists(projectId) }),
        queryClient.invalidateQueries({ queryKey: purchaseOrderKeys.preparation(projectId) }),
        queryClient.invalidateQueries({ queryKey: purchaseOrderKeys.requests(projectId) }),
        queryClient.invalidateQueries({ queryKey: purchaseOrderKeys.pendingRequests }),
        queryClient.invalidateQueries({ queryKey: purchaseOrderKeys.project(projectId) }),
        queryClient.invalidateQueries({ queryKey: purchaseOrderKeys.commitments(projectId) }),
        queryClient.invalidateQueries({ queryKey: projectStatusKeys.project(projectId) }),
        queryClient.invalidateQueries({ queryKey: procurementKeys.projects }),
        queryClient.invalidateQueries({ queryKey: dashboardKeys.all })
      ]);
      onSaved(saved);
    },
    onError: (error) => {
      if (error instanceof ApiError && ["PROCUREMENT_ITEM_SOURCE_CONFLICT", "PROCUREMENT_ITEM_ZERO_ESTIMATE_VALUE", "PROCUREMENT_APPROVAL_SOURCE_CONFLICT"].includes(error.code)) {
        void queryClient.invalidateQueries({ queryKey: procurementKeys.projects });
        void queryClient.invalidateQueries({ queryKey: projectProcurementKeys.lists(projectId) });
      }
      if (error instanceof ApiError && error.fields) {
        setErrors(error.fields);
        if (error.fields.uomId) void queryClient.invalidateQueries({ queryKey: projectProcurementKeys.uoms });
        if (error.fields.vendorId) void queryClient.invalidateQueries({ queryKey: projectProcurementKeys.vendors });
      }
    }
  });
  const reload = useMutation({
    mutationFn: () => getProjectProcurementItem(projectId, baseItem!.id, source),
    onSuccess: (latest) => {
      setBaseItem(latest);
      setDraft(draftFor(latest));
      setVendor(latest.vendor);
      setVendorUnresolved(false);
      setAssignment(null);
      setVendorFieldRevision((previous) => previous + 1);
      setErrors({});
      save.reset();
      void queryClient.invalidateQueries({ queryKey: projectProcurementKeys.lists(projectId) });
      void uoms.refetch();
      firstField.current?.focus();
    }
  });
  const busy = save.isPending || reload.isPending || vendorBusy;
  const conflict = save.error instanceof ApiError && save.error.code === "PROCUREMENT_ITEM_VERSION_CONFLICT";
  const sourceConflict = sourceStale || Boolean(assignment && !assignmentOptions?.some((option) => sameProcurementParent(assignment, option))) || (save.error instanceof ApiError && ["PROCUREMENT_ITEM_SOURCE_CONFLICT", "PROCUREMENT_ITEM_ZERO_ESTIMATE_VALUE", "PROCUREMENT_APPROVAL_SOURCE_CONFLICT"].includes(save.error.code));
  const unchangedUom = Boolean(baseItem && draft.uomId === baseItem.uom.id);
  const hasSelectedActiveUom = Boolean(uoms.data?.some((uom) => uom.id === draft.uomId));
  const historicalUom = baseItem && !uoms.data?.some((uom) => uom.id === baseItem.uom.id)
    ? baseItem.uom : null;
  const selectedUom = uoms.data?.find((uom) => uom.id === draft.uomId) ?? (baseItem?.uom.id === draft.uomId ? baseItem.uom : null);
  const previewPricePaise = rupeesToPaise(draft.price);
  const previewQuantity = parsePlannedOrderQuantity(draft.quantity, selectedUom?.decimalScale ?? 3);
  const previewNetBig = previewPricePaise !== null && previewQuantity !== null
    ? (BigInt(previewPricePaise) * BigInt(previewQuantity) + 500n) / 1000n : null;
  const previewNetPaise = previewNetBig !== null && previewNetBig > 0n && previewNetBig <= BigInt(Number.MAX_SAFE_INTEGER)
    ? Number(previewNetBig) : null;

  function change(key: keyof typeof draft, value: string) {
    setDraft((previous) => ({ ...previous, [key]: value }));
    setErrors((previous) => ({ ...previous, [key]: "", ...(key === "price" ? { pricePaise: "" } : {}),
      ...(key === "quantity" ? { plannedOrderQuantityMilliUnits: "" } : {}) }));
    // A version conflict must be resolved explicitly before another write.
    if (!conflict && !sourceConflict) save.reset();
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || conflict || sourceConflict) return;
    const itemName = draft.itemName.normalize("NFKC").trim().replace(/\s+/gu, " ");
    const brand = draft.brand.normalize("NFKC").trim().replace(/\s+/gu, " ");
    const pricePaise = rupeesToPaise(draft.price);
    const plannedOrderQuantityMilliUnits = parsePlannedOrderQuantity(draft.quantity, selectedUom?.decimalScale ?? 3);
    const allocatedWorkPaise = rupeesToPaise(draft.allocation);
    const allocationUnchanged = Boolean(baseItem && vendor?.id === baseItem.vendor?.id && draft.allocation === initialDraft.allocation);
    const nextErrors: Record<string, string> = {};
    if (vendor && !allocationUnchanged && (allocatedWorkPaise === null || allocatedWorkPaise > MAX_PROCUREMENT_ITEM_PRICE_PAISE)) nextErrors.allocatedWorkPaise = "Enter a positive allocated work amount with up to two decimal places.";
    const selectedSource = source ?? assignment ?? (zeroValueSource ? null : baseItem?.estimateSource);
    if ((!baseItem || zeroValueSource || assignment) && !selectedSource) nextErrors.estimateSource = "Choose an approved estimate item with a positive value.";
    if (signOffItems.length && !approvedMaterials.some(row => row.key === draft.materialSignoffItemKey)) nextErrors.materialSignoffItemKey = "Choose an approved material for this estimate item.";
    if (!itemName || itemName.length > 200) nextErrors.itemName = "Enter an item name of up to 200 characters.";
    if (!brand || brand.length > 200) nextErrors.brand = "Enter a brand of up to 200 characters.";
    if (!draft.uomId || (!unchangedUom && !hasSelectedActiveUom)) nextErrors.uomId = "Choose an available unit of measure.";
    if (plannedOrderQuantityMilliUnits === null) nextErrors.plannedOrderQuantityMilliUnits = `Enter a positive order quantity with at most ${selectedUom?.decimalScale ?? 3} decimal places.`;
    if (vendorUnresolved) nextErrors.vendorId = "Choose an active vendor or clear the vendor selection.";
    if (pricePaise === null || pricePaise > MAX_PROCUREMENT_ITEM_PRICE_PAISE) {
      nextErrors.pricePaise = "Enter a positive price up to ₹90,00,00,00,000.00 with at most two decimal places.";
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    save.mutate({ ...(draft.materialSignoffItemKey ? { materialSignoffItemKey: draft.materialSignoffItemKey } : {}), itemName, brand, uomId: draft.uomId, vendorId: vendor?.id ?? null, pricePaise: pricePaise!, plannedOrderQuantityMilliUnits: plannedOrderQuantityMilliUnits!,
      ...(!vendor || allocationUnchanged ? {} : { allocatedWorkPaise: allocatedWorkPaise! }),
      ...(selectedSource ? { estimateId: selectedSource.estimateId, estimateVersion: selectedSource.estimateVersion, sourceLineItemKey: selectedSource.sourceLineItemKey } : {}) });
  }

  return (
    <ContextPanel
      title={baseItem ? "Edit procurement item" : "Add procurement item"}
      eyebrow={projectName}
      description={parentLabel ? `For ${parentLabel}. Enter the price per unit.` : "Item details and unit price are saved for this project."}
      className="project-procurement-items-editor"
      width="medium"
      dirty={dirty}
      busy={busy}
      onClose={onClose}
      initialFocusRef={firstField}
      returnFocusRef={returnFocusRef}
      fallbackFocusRef={fallbackFocusRef}
      footer={({ requestClose }) => (
        <div className="project-procurement-items-editor__actions">
          <Button variant="destructive-outline" onClick={requestClose} disabled={busy}>Cancel</Button>
          <Button type="submit" form="project-procurement-items-form" busy={save.isPending}
            busyLabel="Saving…" disabled={busy || conflict || sourceConflict || (!unchangedUom && (!uoms.data?.length || uoms.isError))}>
            {baseItem ? "Save changes" : "Add item"}
          </Button>
        </div>
      )}
    >
      <form id="project-procurement-items-form" ref={formRef} onSubmit={submit} noValidate className="project-procurement-items-editor__form">
        {sourceConflict ? <InlineMessage tone="error">The approved estimate changed or this assignment is no longer available. Your entries are preserved. Close this form and refresh the project to review the current estimate before saving.</InlineMessage> : null}
        {save.isError && !sourceConflict ? (
          <InlineMessage tone="error">
            {conflict ? "Someone updated this item. Your entries are preserved. Reload the latest record to replace these entries and edit the current version." : procurementError(save.error, "The item could not be saved. Try again.")}
          </InlineMessage>
        ) : null}
        {conflict ? (
          <Button variant="secondary" onClick={() => reload.mutate()} busy={reload.isPending} busyLabel="Reloading…">
            Reload latest and replace entries
          </Button>
        ) : null}
        {reload.isError ? <InlineMessage tone="error">{procurementError(reload.error, "The latest item could not be loaded. Your entries are still available.")}</InlineMessage> : null}
        <fieldset disabled={busy}>
          {baseItem && (!baseItem.estimateSource || zeroValueSource) && !source && assignmentOptions ? <Field id="procurement-item-assignment" label="Estimate item" error={errors.estimateSource}
            hint={zeroValueSource ? "The previous estimate item has no eligible value. Select a positive-value item to reassign this saved item." : "Select an approved estimate item to assign this saved item. Its assignment cannot be changed after saving."}>
            {(props) => <Select {...props} value={assignment?.sourceLineItemKey ?? ""} onChange={(event) => setAssignment(assignmentOptions.find((option) => option.sourceLineItemKey === event.target.value) ?? null)}>
              <option value="">{zeroValueSource ? "Choose an eligible estimate item" : "Keep unassigned"}</option>
              {assignmentOptions.map((option) => <option key={option.sourceLineItemKey} value={option.sourceLineItemKey}>{option.label}</option>)}
            </Select>}
          </Field> : null}
          {signOffItems.length ? <Field id="procurement-material-signoff-item" label="Approved material" required error={errors.materialSignoffItemKey}>
            {props => <Select {...props} value={draft.materialSignoffItemKey} onChange={event => {
              const key = event.target.value;
              const chosen = approvedMaterials.find(row => row.key === key);
              if (!chosen) { change("materialSignoffItemKey", ""); return; }
              const proposal = chosen.proposal;
              const unit = uoms.data?.find(row => [row.code, row.name].some(label => label.toLowerCase() === chosen.unit.toLowerCase()));
              setDraft(previous => ({ ...previous, materialSignoffItemKey: key, itemName: proposal.description,
                brand: proposal.brandName ?? "", price: (proposal.unitPricePaise / 100).toFixed(2),
                quantity: String(proposal.quantity), uomId: unit?.id ?? "" }));
              setErrors(previous => ({ ...previous, materialSignoffItemKey: "" }));
              if (vendor?.id !== proposal.vendorId) setVendor(null);
            }}>
              <option value="">Select approved material</option>
              {approvedMaterials.map(row => <option key={row.key} value={row.key}>{row.proposal.description} · {row.proposal.brandName} · {row.proposal.vendorName}</option>)}
            </Select>}
          </Field> : null}
          <Field id="procurement-item-name" label="Item name" required error={errors.itemName}>
            {(props) => <Input {...props} ref={firstField} value={draft.itemName} maxLength={200} onChange={(event) => change("itemName", event.target.value)} autoComplete="off" />}
          </Field>
          <Field id="procurement-item-brand" label="Brand" required error={errors.brand}>
            {(props) => <Input {...props} value={draft.brand} maxLength={200} onChange={(event) => change("brand", event.target.value)} autoComplete="off" />}
          </Field>
          <ProcurementVendorField key={vendorFieldRevision} variant="active-select" value={vendor} error={errors.vendorId}
            onChange={(selected) => {
              if (selected?.id !== vendor?.id) setDraft((previous) => ({ ...previous, allocation: "" }));
              setVendor(selected);
              setErrors((previous) => ({ ...previous, vendorId: "" }));
              if (!conflict && !sourceConflict) save.reset();
            }} onBusyChange={setVendorBusy} onUnresolvedChange={setVendorUnresolved} />
          <Field id="procurement-item-uom" label="UOM" required error={errors.uomId}
            hint="Active units from Configuration.">
            {(props) => <Select {...props} value={draft.uomId} onChange={(event) => change("uomId", event.target.value)} disabled={uoms.isPending || uoms.isError}>
              <option value="">Select a unit</option>
              {historicalUom ? <option value={historicalUom.id}>{historicalUom.code} — {historicalUom.name}{historicalUom.status === "active" ? " (current unit)" : " (unavailable for new items)"}</option> : null}
              {(uoms.data ?? []).map((uom) => <option key={uom.id} value={uom.id}>{uom.code} — {uom.name}</option>)}
            </Select>}
          </Field>
          {uoms.isPending ? <p role="status">Loading units of measure…</p> : uoms.isError ? (
            <InlineMessage tone="error" action={<Button variant="secondary" onClick={() => void uoms.refetch()}>Retry units</Button>}>
              Units of measure could not be loaded.{baseItem ? " You can keep the current unit while updating the other fields." : " Retry before adding an item."}
            </InlineMessage>
          ) : !uoms.data.length ? <InlineMessage tone="warning">No active units are available. Ask an administrator to activate a unit of measure.{baseItem ? " The current unit can be retained." : ""}</InlineMessage> : null}
          {baseItem && unchangedUom && baseItem.uom.status !== "active" ? <InlineMessage tone="warning">This item's current unit is {baseItem.uom.status}. You can retain it or choose an active unit.</InlineMessage> : null}
          <Field id="procurement-item-price" label="Price (INR)" required error={errors.pricePaise}
            hint="Unit price in rupees per selected UOM. Up to 2 decimal places.">
            {(props) => <Input {...props} type="text" inputMode="decimal" value={draft.price} maxLength={20} onChange={(event) => change("price", event.target.value)} placeholder="0.00" />}
          </Field>
          <Field id="procurement-item-quantity" label={`Planned order quantity${selectedUom ? ` (${selectedUom.code})` : ""}`} required error={errors.plannedOrderQuantityMilliUnits}
            hint={`Enter up to ${selectedUom?.decimalScale ?? 3} decimal places.`}>
            {(props) => <Input {...props} type="text" inputMode="decimal" value={draft.quantity} maxLength={16} onChange={(event) => change("quantity", event.target.value)} placeholder="0" />}
          </Field>
          <dl className="project-procurement-items__amount-preview" aria-label="Planned order amount before GST">
            <div><dt>Planned amount, before GST</dt><dd>{previewNetPaise === null ? "Enter price and quantity" : formatPaise(previewNetPaise)}</dd></div>
          </dl>
          {vendor ? <Field id="procurement-item-allocation" label="Allocated work (INR)" required={!baseItem || vendor.id !== baseItem.vendor?.id || baseItem.allocatedWorkPaise != null} error={errors.allocatedWorkPaise}
            hint={baseItem?.allocatedWorkPaise == null && vendor.id === baseItem?.vendor?.id ? "Not recorded. Leave unchanged for unrelated edits. Missing historical values must be corrected by Super Admin before new unverified work is allocated." : "This item's allowed vendor work must cover the final order amount including the GST confirmed during purchase order review. The vendor limit applies across all projects."}>
            {(props) => <Input {...props} inputMode="decimal" value={draft.allocation} maxLength={20} onChange={(event) => change("allocation", event.target.value)} placeholder={baseItem?.allocatedWorkPaise == null && vendor.id === baseItem?.vendor?.id ? "Not recorded" : "0.00"} />}
          </Field> : null}
        </fieldset>
      </form>
    </ContextPanel>
  );
}
