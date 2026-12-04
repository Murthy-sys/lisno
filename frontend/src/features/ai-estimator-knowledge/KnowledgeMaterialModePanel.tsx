import { useMutation, useQueries, useQueryClient } from "@tanstack/react-query";
import { forwardRef, useEffect, useId, useImperativeHandle, useRef, useState } from "react";
import { ApiError } from "../../api/client";
import { Button } from "../../components/ui/Button";
import { Dialog } from "../../components/ui/Dialog";
import { Field, Input, Radio, Select, Textarea } from "../../components/ui/Field";
import { InlineMessage } from "../../components/ui/InlineMessage";
import { Surface } from "../../components/ui/Surface";
import { createKnowledgeMaterialOption, getKnowledgeItem, listKnowledgeMaterialOptions, updateKnowledgeMaterialConfiguration } from "./knowledgeApi";
import { syncKnowledgeLifecycleMutation } from "./knowledgeMutationSync";
import { knowledgeQueryKeys } from "./knowledgeQueryKeys";
import { materialSelectionKeys } from "../workflow/materialSelectionsApi";
import type { KnowledgeItemDetail, KnowledgeMaterialConfiguration, KnowledgeMaterialItem, KnowledgeMaterialItemChange, KnowledgeMaterialOption, KnowledgeRevision } from "./knowledgeTypes";
import { KNOWLEDGE_MATERIAL_ITEM_LIMIT, normalizeKnowledgeMaterialItems } from "../../../../shared/knowledge/knowledgeMaterial";
import { KnowledgeMaterialBrandPicker } from "./KnowledgeMaterialBrandPicker";
import { KnowledgeMaterialItemsTable } from "./KnowledgeMaterialItemsTable";
import { KnowledgeUnsavedChangesDialog } from "./KnowledgeUnsavedChangesDialog";
import "./knowledge-material-mode.css";

export interface KnowledgeMaterialModePanelHandle {
  save: () => Promise<boolean>;
  discard: () => void;
}

type MaterialRevision = Pick<KnowledgeRevision, "id" | "revisionNumber" | "status" | "category" | "material" | "materialItems">;
export interface MaterialModeItem {
  readonly mainLineId: string;
  readonly version: number;
  readonly activeRevision: MaterialRevision | null;
  readonly draftRevision: MaterialRevision | null;
}

export interface MaterialModeDataSource {
  readonly itemKey: (id: string) => readonly unknown[];
  readonly listOptions: typeof listKnowledgeMaterialOptions;
  readonly createOption: typeof createKnowledgeMaterialOption;
  readonly getItem: (id: string) => Promise<MaterialModeItem>;
  readonly save: (id: string, revisionId: string, input: Parameters<typeof updateKnowledgeMaterialConfiguration>[2]) => Promise<MaterialModeItem>;
}

interface Props {
  readonly item: MaterialModeItem;
  readonly dataSource?: MaterialModeDataSource;
  readonly editable: boolean;
  readonly canCreateOptions: boolean;
  readonly onDirtyChange: (dirty: boolean) => void;
  readonly onSavingChange: (saving: boolean) => void;
  readonly onSaveErrorChange: (message: string | null) => void;
  readonly onAnnouncement: (message: string) => void;
}

interface MaterialForm {
  description: string;
  brandId: string;
  brandIds: string[];
  packSize: string;
  minimumOrderQuantity: string;
  verificationBeforeDelivery: boolean | undefined;
  verificationAfterDelivery: boolean | undefined;
  leadTime: KnowledgeMaterialConfiguration["leadTime"] | "";
  stockCheckRequired: boolean | undefined;
  materialTypeId: string;
  price: string;
}

const OPTION_KINDS = ["brand", "material_type", "pack_size"] as const;
const LEAD_TIMES = [
  ["under_1_day", "<1 day"], ["under_3_days", "<3 days"],
  ["under_7_days", "<7 days"], ["15_days", "15 days"]
] as const;

function formFor(material?: KnowledgeMaterialConfiguration): MaterialForm {
  return {
    description: material?.description ?? "", brandIds: material?.brandId ? [material.brandId] : [], brandId: material?.brandId ?? "", packSize: material?.packSize ?? "",
    minimumOrderQuantity: material?.minimumOrderQuantity?.toString() ?? "",
    verificationBeforeDelivery: material?.verificationBeforeDelivery,
    verificationAfterDelivery: material?.verificationAfterDelivery,
    leadTime: material?.leadTime ?? "", stockCheckRequired: material?.stockCheckRequired,
    materialTypeId: material?.materialTypeId ?? "",
    price: material?.pricePaise === undefined ? "" : `${Math.floor(material.pricePaise / 100)}.${String(material.pricePaise % 100).padStart(2, "0")}`
  };
}

function brandsForType(items: readonly KnowledgeMaterialItem[], typeId: string) {
  return [...new Set(items.flatMap(row => row.materialTypeId === typeId && row.brandId ? [row.brandId] : []))];
}

function editFormFor(items: readonly KnowledgeMaterialItem[], row?: KnowledgeMaterialItem) {
  const next = formFor(row);
  if (row?.materialTypeId) next.brandIds = brandsForType(items, row.materialTypeId);
  return next;
}

function payloadFor(form: MaterialForm, includePrice: boolean): KnowledgeMaterialConfiguration {
  const quantity = form.minimumOrderQuantity.trim();
  const price = includePrice ? form.price.trim() : "";
  if (!form.description.trim() || !form.brandId || !form.packSize.trim() || !quantity || !form.materialTypeId) {
    throw new Error("Enter a description, brand, pack size, MOQ and material type for this item.");
  }
  if (quantity && (!/^\d+$/u.test(quantity) || !Number.isSafeInteger(Number(quantity)) || Number(quantity) < 1)) {
    throw new Error("MOQ must be a positive whole number of packs.");
  }
  if (price && !/^\d+(?:\.\d{1,2})?$/u.test(price)) throw new Error("Enter a nonnegative price with no more than two decimal places.");
  const [rupees, fraction = ""] = price.split(".");
  const pricePaise = Number(rupees) * 100 + Number(fraction.padEnd(2, "0"));
  if (price && !Number.isSafeInteger(pricePaise)) throw new Error("Price is too large. Enter a smaller amount.");
  return {
    ...(form.description.trim() ? { description: form.description.trim() } : {}),
    ...(form.brandId ? { brandId: form.brandId } : {}),
    ...(form.packSize.trim() ? { packSize: form.packSize.trim() } : {}),
    ...(quantity ? { minimumOrderQuantity: Number(quantity) } : {}),
    ...(form.verificationBeforeDelivery !== undefined ? { verificationBeforeDelivery: form.verificationBeforeDelivery } : {}),
    ...(form.verificationAfterDelivery !== undefined ? { verificationAfterDelivery: form.verificationAfterDelivery } : {}),
    ...(form.leadTime ? { leadTime: form.leadTime } : {}),
    ...(form.stockCheckRequired !== undefined ? { stockCheckRequired: form.stockCheckRequired } : {}),
    ...(form.materialTypeId ? { materialTypeId: form.materialTypeId } : {}),
    ...(price ? { pricePaise } : {})
  };
}

export const KnowledgeMaterialModePanel = forwardRef<KnowledgeMaterialModePanelHandle, Props>(function KnowledgeMaterialModePanel(
  { item, dataSource, editable, canCreateOptions, onDirtyChange, onSavingChange, onSaveErrorChange, onAnnouncement }, ref
) {
  const queryClient = useQueryClient();
  const id = useId();
  const createOption = dataSource?.createOption ?? createKnowledgeMaterialOption;
  const [savedItem, setSavedItem] = useState(item);
  const savedRef = useRef(savedItem);
  savedRef.current = savedItem;
  const descriptionRef = useRef<HTMLTextAreaElement>(null);
  const focusForm = useRef(false);
  const [variant, setVariant] = useState(false);
  const [creatingBrand, setCreatingBrand] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [addId, setAddId] = useState(() => crypto.randomUUID());
  const [base, setBase] = useState(() => ({ form: formFor(), version: item.version }));
  const [form, setForm] = useState(() => formFor());
  const [error, setError] = useState<string | null>(null);
  const [conflicted, setConflicted] = useState(false);
  const [reloading, setReloading] = useState(false);
  type RowAction = { kind: "edit" | "remove" | "variant"; id: string } | { kind: "reset" };
  const [pendingAction, setPendingAction] = useState<RowAction | null>(null);
  const [removeTarget, setRemoveTarget] = useState<{ id: string; name: string; version: number } | null>(null);
  const dirty = JSON.stringify(form) !== JSON.stringify(base.form);
  const savedRevision = (savedItem.draftRevision ?? savedItem.activeRevision)!;
  const items = normalizeKnowledgeMaterialItems(savedRevision);
  const saveRevisionId = dataSource ? savedRevision.id : (item.draftRevision ?? item.activeRevision)!.id;
  const optionQueries = useQueries({ queries: OPTION_KINDS.map(kind => ({
    queryKey: [...knowledgeQueryKeys.materialOptions(item.mainLineId), kind, ...(dataSource ? ["procurement"] : [])],
    queryFn: () => (dataSource?.listOptions ?? listKnowledgeMaterialOptions)({ kind, mainLineId: item.mainLineId })
  })) });
  const editingDetails = Boolean(editingId) || variant;
  const originalBrandIds = brandsForType(items, form.materialTypeId);
  const addedBrandIds = form.brandIds.filter(brand => !originalBrandIds.includes(brand));
  const removedBrandIds = originalBrandIds.filter(brand => !form.brandIds.includes(brand));
  const retainEditedBrand = editingId !== null && form.brandIds.includes(form.brandId);
  const showItemDetails = variant || retainEditedBrand || addedBrandIds.length > 0 || (!editingId && (!form.materialTypeId || !originalBrandIds.length));
  const unlinkingBrands = !variant && removedBrandIds.length > 0;
  const options = (kind: typeof OPTION_KINDS[number]) => optionQueries[OPTION_KINDS.indexOf(kind)]!;

  function resetForm(saved: MaterialModeItem, nextEditingId: string | null = null) {
    const rows = normalizeKnowledgeMaterialItems((saved.draftRevision ?? saved.activeRevision)!);
    const selected = nextEditingId ? rows.find(row => row.id === nextEditingId) : undefined;
    const next = editFormFor(rows, selected);
    setVariant(false); setEditingId(selected?.id ?? null); setAddId(crypto.randomUUID());
    setBase({ form: next, version: saved.version }); setForm(next); setError(null); setConflicted(false);
    focusForm.current = true;
  }

  useEffect(() => {
    if (item.version < savedRef.current.version) return;
    setSavedItem(item);
    if (!dirty && !variant) {
      const rows = normalizeKnowledgeMaterialItems((item.draftRevision ?? item.activeRevision)!);
      const selected = editingId ? rows.find(row => row.id === editingId) : undefined;
      const next = editFormFor(rows, selected);
      setBase({ form: next, version: item.version }); setForm(next);
      if (editingId && !selected) setEditingId(null);
    }
  }, [item]);
  useEffect(() => { onDirtyChange(dirty); }, [dirty, onDirtyChange]);
  useEffect(() => { onSaveErrorChange(error); }, [error, onSaveErrorChange]);

  type BrandSelection = NonNullable<Parameters<typeof updateKnowledgeMaterialConfiguration>[2]["brandSelection"]>;
  const saveMutation = useMutation({
    mutationFn: async ({ itemChange, brandSelection, version }: { itemChange?: KnowledgeMaterialItemChange; brandSelection?: BrandSelection; version: number }) => (dataSource?.save ?? updateKnowledgeMaterialConfiguration)(item.mainLineId, saveRevisionId, {
      expectedVersion: version, category: "material", ...(itemChange ? { itemChange } : { brandSelection })
    }),
    onSuccess: async (saved, { itemChange }) => {
      savedRef.current = saved; setSavedItem(saved); resetForm(saved); setRemoveTarget(null);
      if (dataSource) queryClient.setQueryData(dataSource.itemKey(saved.mainLineId), saved);
      await Promise.all([
        dataSource
          ? Promise.all([
              queryClient.invalidateQueries({ queryKey: dataSource.itemKey(saved.mainLineId) }),
              queryClient.invalidateQueries({ queryKey: knowledgeQueryKeys.item(saved.mainLineId) }),
              queryClient.invalidateQueries({ queryKey: knowledgeQueryKeys.itemLists() })
            ])
          : syncKnowledgeLifecycleMutation(queryClient, saved as KnowledgeItemDetail),
        queryClient.invalidateQueries({ queryKey: knowledgeQueryKeys.materialOptions() }),
        queryClient.invalidateQueries({ queryKey: materialSelectionKeys.all })
      ]);
      onAnnouncement(!itemChange ? "Material brands saved." : itemChange.operation === "add" ? "Material item added." : itemChange.operation === "remove" ? "Material item removed." : "Material item saved.");
    },
    onError: failure => {
      const conflict = failure instanceof ApiError && (failure.status === 409 || failure.status === 404);
      setConflicted(conflict);
      setError(conflict ? "This configuration changed elsewhere. Your edits are retained. Load saved values to review the current version." : failure.message);
    }
  });
  const busy = saveMutation.isPending || reloading || creatingBrand;
  useEffect(() => { onSavingChange(busy); }, [busy, onSavingChange]);
  useEffect(() => {
    if (focusForm.current && !busy && !pendingAction && !removeTarget) { descriptionRef.current?.focus(); focusForm.current = false; }
  }, [busy, pendingAction, removeTarget, editingId, addId]);
  async function saveForm(): Promise<boolean> {
    if (!editable || busy) return false;
    if (!dirty) return true;
    setError(null);
    try {
      const membershipChanged = addedBrandIds.length > 0 || removedBrandIds.length > 0;
      const updateDetailsOnly = retainEditedBrand && !membershipChanged && base.form.materialTypeId === form.materialTypeId;
      const addOneBrand = !editingId && !removedBrandIds.length && addedBrandIds.length === 1;
      if (variant || updateDetailsOnly || addOneBrand) {
        const brandId = editingDetails ? form.brandId : addedBrandIds[0]!;
        const value = payloadFor({ ...form, brandId }, !dataSource);
        await saveMutation.mutateAsync({ itemChange: { operation: editingId ? "update" : "add", id: editingId ?? addId, value }, version: base.version });
      } else {
        if (!editingId && !membershipChanged) {
          throw new Error(form.materialTypeId ? "Select a new brand, or use Add variant for an existing brand." : "Enter a description, brand, pack size, MOQ and material type for this item.");
        }
        let newItemDetails: BrandSelection["newItemDetails"];
        if (addedBrandIds.length || retainEditedBrand) {
          const { materialTypeId, brandId, ...details } = payloadFor({ ...form, brandId: addedBrandIds[0] ?? form.brandId }, !dataSource);
          newItemDetails = details;
        }
        await saveMutation.mutateAsync({ version: base.version, brandSelection: {
          materialTypeId: form.materialTypeId, brandIds: form.brandIds, ...(editingId ? { editedItemId: editingId } : {}), ...(newItemDetails ? { newItemDetails } : {})
        } });
      }
      return true;
    } catch (failure) {
      if (!(failure instanceof ApiError)) setError(failure instanceof Error ? failure.message : "The item could not be saved.");
      return false;
    }
  }
  useImperativeHandle(ref, () => ({
    save: saveForm,
    discard: () => resetForm(savedRef.current)
  }));
  const disabled = !editable || busy;
  function change<K extends keyof MaterialForm>(key: K, value: MaterialForm[K]) {
    setForm(current => ({ ...current, [key]: value })); setError(null);
  }
  function performAction(action: RowAction) {
    const current = savedRef.current;
    if (action.kind === "remove") {
      const row = normalizeKnowledgeMaterialItems((current.draftRevision ?? current.activeRevision)!).find(row => row.id === action.id);
      if (row) setRemoveTarget({ id: row.id, name: row.description || "this material item", version: current.version });
    } else if (action.kind === "variant") {
      const row = normalizeKnowledgeMaterialItems((current.draftRevision ?? current.activeRevision)!).find(row => row.id === action.id);
      if (!row) return;
      resetForm(current);
      setVariant(true);
      setForm(formFor(row));
    } else resetForm(current, action.kind === "edit" ? action.id : null);
  }
  function requestAction(action: RowAction) {
    if (!editable || busy) return;
    if (dirty) setPendingAction(action); else performAction(action);
  }
  async function loadSaved() {
    setReloading(true);
    try {
      const saved = await (dataSource?.getItem ?? getKnowledgeItem)(item.mainLineId);
      queryClient.setQueryData(dataSource?.itemKey(item.mainLineId) ?? knowledgeQueryKeys.item(item.mainLineId), saved);
      savedRef.current = saved; setSavedItem(saved); resetForm(saved); setRemoveTarget(null);
      onAnnouncement("Saved Material values loaded.");
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Saved values could not be loaded."); }
    finally { setReloading(false); }
  }

  return <Surface as="section" className="knowledge-workspace-section knowledge-material-mode" aria-label="Material Mode">
    <div className="knowledge-section-heading"><div><h2>Mode</h2><p>Material details and delivery checks.</p></div></div>
    {editable ? <div className="knowledge-material-form" key={editingId ?? addId}>
    <h3>{editingId ? "Edit material item" : variant ? "Add material variant" : "Material items"}</h3>
    <div className="knowledge-material-grid">
      <MaterialOptionSelect id={`${id}-type`} label="Type of material" kind="material_type" value={form.materialTypeId} query={options("material_type")} createOption={createOption}
        disabled={disabled} canCreate={canCreateOptions} onChange={materialTypeId => {
          const brandIds = brandsForType(items, materialTypeId);
          if (editingId && form.brandId && !brandIds.includes(form.brandId)) brandIds.push(form.brandId);
          if (!editingDetails) {
            setBase(current => ({ ...current, form: { ...current.form, materialTypeId, brandIds } }));
          }
          setForm(current => ({ ...current, materialTypeId, brandIds })); setError(null);
        }} />
      {variant
        ? <MaterialOptionSelect id={`${id}-brand`} label="Brand" kind="brand" value={form.brandId} query={options("brand")} createOption={createOption}
            disabled={disabled} canCreate={canCreateOptions} onChange={value => change("brandId", value)} />
        : <div><KnowledgeMaterialBrandPicker key={form.materialTypeId} options={options("brand").data?.items ?? []} selected={form.brandIds}
            disabled={disabled || !form.materialTypeId || options("brand").isPending || options("brand").isError}
            canCreate={canCreateOptions} createOption={createOption} onCreating={setCreatingBrand} onChange={ids => change("brandIds", ids)} />
          <OptionQueryState query={options("brand")} label="brands" /></div>}
    </div>
    {showItemDetails && <>
    <Field id={`${id}-description`} label="Description">{props => <Textarea {...props} ref={descriptionRef} rows={3} maxLength={4000} disabled={disabled} value={form.description} onChange={event => change("description", event.target.value)} />}</Field>
    <div className="knowledge-material-grid">
      <Field id={`${id}-pack`} label="Pack size" hint="Choose a saved size or enter any value, for example 20 kg or Box of 12.">{props => <>
        <Input {...props} list={`${id}-packs`} maxLength={200} disabled={disabled} value={form.packSize} onChange={event => change("packSize", event.target.value)} />
        <datalist id={`${id}-packs`}>{options("pack_size").data?.items.map(option => <option key={option.id} value={option.name} />)}</datalist>
        <OptionQueryState query={options("pack_size")} label="pack sizes" />
      </>}</Field>
      <Field id={`${id}-moq`} label="MOQ (minimum order quantity)" hint="Number of packs.">{props => <Input {...props} inputMode="numeric" disabled={disabled} value={form.minimumOrderQuantity} onChange={event => change("minimumOrderQuantity", event.target.value)} />}</Field>
      <BooleanChoice id={`${id}-before`} label="Physical verification before delivery" value={form.verificationBeforeDelivery} disabled={disabled} onChange={value => change("verificationBeforeDelivery", value)} />
      <BooleanChoice id={`${id}-after`} label="Physical verification after delivery" value={form.verificationAfterDelivery} disabled={disabled} onChange={value => change("verificationAfterDelivery", value)} />
      <BooleanChoice id={`${id}-stock`} label="Check stock before ordering" value={form.stockCheckRequired} disabled={disabled} onChange={value => change("stockCheckRequired", value)} />
    </div>
    <fieldset className="knowledge-material-choice" disabled={disabled}><legend>Lead time</legend><div>
      {LEAD_TIMES.map(([value, label]) => <label key={value}><Radio name={`${id}-lead`} value={value} checked={form.leadTime === value} onChange={() => change("leadTime", value)} />{label}</label>)}
    </div></fieldset>
    {!dataSource && <div className="knowledge-material-grid knowledge-material-grid--price">
      <Field id={`${id}-price`} label="Price (₹ per pack, before GST)">{props => <Input {...props} inputMode="decimal" disabled={disabled} value={form.price} onChange={event => change("price", event.target.value)} />}</Field>
    </div>}
    </>}
    {unlinkingBrands && <p className="ui-field__hint">Saving unlinks the unchecked brands and their variants from this material type.</p>}
    <div className="knowledge-material-actions"><Button disabled={!dirty || busy || (!editingId && !removedBrandIds.length && items.length >= KNOWLEDGE_MATERIAL_ITEM_LIMIT)} busy={saveMutation.isPending} onClick={() => void saveForm()}>{editingId ? "Save changes" : variant ? "Save variant" : originalBrandIds.length ? "Save brands" : "Add item"}</Button>
      {(editingDetails || removedBrandIds.length > 0 || addedBrandIds.length > 0) ? <Button variant="quiet" disabled={busy} onClick={() => requestAction({ kind: "reset" })}>{editingDetails ? "Cancel editing" : "Cancel changes"}</Button> : null}</div>
    {!editingId && items.length >= KNOWLEDGE_MATERIAL_ITEM_LIMIT ? <p role="status">A Main Line can contain up to {KNOWLEDGE_MATERIAL_ITEM_LIMIT} material items.</p> : null}
    </div> : null}
    {error && !pendingAction && !removeTarget ? <InlineMessage tone="error" role="alert">{error}{conflicted ? <Button variant="secondary" busy={reloading} onClick={() => void loadSaved()}>Discard edits and load saved values</Button> : null}</InlineMessage> : null}
    {!editable ? <><OptionQueryState query={options("brand")} label="brands" /><OptionQueryState query={options("material_type")} label="material types" /></> : null}
    <KnowledgeMaterialItemsTable items={items} brands={options("brand").data?.items ?? []} types={options("material_type").data?.items ?? []}
      showPrices={!dataSource} editable={editable} busy={busy} onAddVariant={id => requestAction({ kind: "variant", id })} onEdit={id => requestAction({ kind: "edit", id })} onRemove={id => requestAction({ kind: "remove", id })} />
    {pendingAction ? <KnowledgeUnsavedChangesDialog busy={busy} error={error} onStay={() => setPendingAction(null)}
      onDiscard={() => { const action = pendingAction; resetForm(savedRef.current); setPendingAction(null); performAction(action); }}
      onSave={() => { const action = pendingAction; void saveForm().then(saved => { if (saved) { setPendingAction(null); performAction(action); } }); }} /> : null}
    {removeTarget ? <Dialog title="Remove material item?" eyebrow="Configuration" description={`Remove ${removeTarget.name} from this draft?`} role="alertdialog" busy={busy}
      onClose={() => setRemoveTarget(null)} fallbackFocusRef={descriptionRef}>
      {error ? <div className="ui-dialog__body"><InlineMessage tone="error" role="alert">{error}</InlineMessage></div> : null}
      <div className="ui-dialog__actions"><Button variant="quiet" disabled={busy} onClick={() => setRemoveTarget(null)}>Cancel</Button>
        <Button variant="destructive-outline" busy={saveMutation.isPending} onClick={() => { setError(null); void saveMutation.mutateAsync({ itemChange: { operation: "remove", id: removeTarget.id }, version: removeTarget.version }).catch(() => undefined); }}>Remove item</Button></div>
    </Dialog> : null}
  </Surface>;
});

function BooleanChoice({ id, label, value, disabled, onChange }: {
  id: string; label: string; value: boolean | undefined; disabled: boolean; onChange: (value: boolean) => void;
}) {
  return <fieldset className="knowledge-material-choice" disabled={disabled}><legend>{label}</legend><div>
    {[true, false].map(option => <label key={String(option)}><Radio name={id} checked={value === option} onChange={() => onChange(option)} />{option ? "Yes" : "No"}</label>)}
  </div></fieldset>;
}

type OptionQuery = { data?: { items: readonly KnowledgeMaterialOption[] }; isPending: boolean; isError: boolean; isFetching: boolean; refetch: () => Promise<unknown> };

function OptionQueryState({ query, label }: { query: OptionQuery; label: string }) {
  if (query.isError) return <p role="alert">Could not load {label}. <Button variant="quiet" size="compact" busy={query.isFetching} onClick={() => void query.refetch()}>Retry {label}</Button></p>;
  if (query.isPending) return <p role="status">Loading {label}…</p>;
  return null;
}

function MaterialOptionSelect({ id, label, kind, value, query, disabled, canCreate, createOption, onChange }: {
  id: string; label: string; kind: "brand" | "material_type"; value: string; query: OptionQuery;
  disabled: boolean; canCreate: boolean; createOption: typeof createKnowledgeMaterialOption; onChange: (value: string) => void;
}) {
  const queryClient = useQueryClient();
  const selectRef = useRef<HTMLSelectElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const returnFocus = useRef(false);
  const mounted = useRef(true);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [created, setCreated] = useState<KnowledgeMaterialOption[]>([]);
  const available = [...(query.data?.items ?? []), ...created.filter(option => !query.data?.items.some(saved => saved.id === option.id))];
  const mutation = useMutation({
    mutationFn: () => createOption({ kind, name: name.trim() }),
    onSuccess: async option => {
      if (!mounted.current) { await queryClient.invalidateQueries({ queryKey: knowledgeQueryKeys.materialOptions() }); return; }
      setCreated(current => [...current.filter(entry => entry.id !== option.id), option]);
      onChange(option.id); setAdding(false); setName("");
      returnFocus.current = true;
      await queryClient.invalidateQueries({ queryKey: knowledgeQueryKeys.materialOptions() });
    }
  });
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => { if (adding) inputRef.current?.focus(); }, [adding]);
  useEffect(() => {
    if (returnFocus.current && !adding && !disabled && !mutation.isPending && !query.isPending && !query.isError) {
      selectRef.current?.focus();
      returnFocus.current = false;
    }
  }, [adding, disabled, mutation.isPending, query.isPending, query.isError]);
  return <div className="knowledge-material-option">
    <Field id={id} label={label}>{props => <Select {...props} ref={selectRef} value={value} disabled={disabled || mutation.isPending || query.isPending || query.isError}
      onChange={event => { if (event.target.value === "__add__") { setAdding(true); mutation.reset(); } else onChange(event.target.value); }}>
      <option value="">Select {label.toLowerCase()}</option>
      {value && !available.some(option => option.id === value) ? <option value={value}>Saved selection unavailable</option> : null}
      {available.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
      {canCreate ? <option value="__add__">Add item…</option> : null}
    </Select>}</Field>
    <OptionQueryState query={query} label={label.toLowerCase()} />
    {!query.isPending && !query.isError && !available.length ? <p className="ui-field__hint">No {label.toLowerCase()} choices yet.{canCreate ? " Choose Add item to create one." : " Ask a Configuration administrator to add one."}</p> : null}
    {adding ? <div className="knowledge-material-add">
      <Field id={`${id}-new`} label={`New ${label.toLowerCase()}`}>{props => <Input {...props} ref={inputRef} value={name} maxLength={200} disabled={disabled || mutation.isPending} onChange={event => setName(event.target.value)} />}</Field>
      {mutation.error ? <p role="alert">{mutation.error.message}</p> : null}
      <div><Button disabled={disabled || !name.trim()} busy={mutation.isPending} onClick={() => mutation.mutate()}>Add {label.toLowerCase()}</Button>
        <Button variant="quiet" disabled={mutation.isPending} onClick={() => { setAdding(false); setName(""); selectRef.current?.focus(); }}>Cancel</Button></div>
    </div> : null}
  </div>;
}
