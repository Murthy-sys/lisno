import { useMutation, useQueries, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { forwardRef, useEffect, useId, useImperativeHandle, useRef, useState, type ReactNode } from "react";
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
import type { MaterialSpecificationValues } from "../../../../shared/knowledge/materialConfigurationEngine";
import { KnowledgeMaterialBrandPicker } from "./KnowledgeMaterialBrandPicker";
import { KnowledgeMaterialItemsTable } from "./KnowledgeMaterialItemsTable";
import {
  canonicalMaterialDecimal, MaterialSpecificationFieldList, MaterialSpecificationFields, MaterialSpecificationManager,
  useMaterialSpecifications, validateMaterialSpecifications, type MaterialSpecificationDataSource
} from "./KnowledgeMaterialSpecifications";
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
  readonly specifications?: MaterialSpecificationDataSource;
  readonly invalidateConsumers?: (client: QueryClient) => Promise<void>;
}

interface Props {
  readonly item: MaterialModeItem;
  readonly dataSource?: MaterialModeDataSource;
  readonly editable: boolean;
  readonly canCreateOptions: boolean;
  readonly enableMaterialEngine?: boolean;
  readonly canReadSpecifications?: boolean;
  readonly canManageSpecifications?: boolean;
  readonly renderItemSettings?: (item: KnowledgeMaterialItem) => ReactNode;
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
  packQuantity: string;
  packUnit: string;
  specification?: MaterialSpecificationValues;
  newBrandSpecification?: MaterialSpecificationValues;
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
    packQuantity: material?.packQuantity?.quantity ?? "", packUnit: material?.packQuantity?.unit ?? "",
    specification: material?.specification,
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
  const packUnit = form.packUnit.trim();
  const packAmount = form.packQuantity.trim();
  const packQuantity = canonicalMaterialDecimal(packAmount);
  if ((packAmount || packUnit) && (!packQuantity || packQuantity === "0" || !packUnit)) {
    throw new Error("Enter a positive pack quantity and its unit, or leave both fields blank.");
  }
  return {
    ...(form.description.trim() ? { description: form.description.trim() } : {}),
    ...(form.brandId ? { brandId: form.brandId } : {}),
    ...(form.packSize.trim() ? { packSize: form.packSize.trim() } : {}),
    ...(packQuantity && packUnit ? { packQuantity: { quantity: packQuantity, unit: packUnit } } : {}),
    ...(form.specification ? { specification: form.specification } : {}),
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
  { item, dataSource, editable, canCreateOptions, enableMaterialEngine, canReadSpecifications, canManageSpecifications, renderItemSettings, onDirtyChange, onSavingChange, onSaveErrorChange, onAnnouncement }, ref
) {
  const queryClient = useQueryClient();
  const id = useId();
  const createOption = dataSource?.createOption ?? createKnowledgeMaterialOption;
  const [savedItem, setSavedItem] = useState(item);
  const savedRef = useRef(savedItem);
  savedRef.current = savedItem;
  const descriptionRef = useRef<HTMLTextAreaElement>(null);
  const focusForm = useRef(false);
  const [variantSource, setVariantSource] = useState<{ id: string; specification?: MaterialSpecificationValues } | null>(null);
  const [creatingBrand, setCreatingBrand] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [addId, setAddId] = useState(() => crypto.randomUUID());
  const [base, setBase] = useState(() => ({ form: formFor(), version: item.version }));
  const [form, setForm] = useState(() => formFor());
  const [error, setError] = useState<string | null>(null);
  const [specificationErrors, setSpecificationErrors] = useState<Readonly<Record<string, string>>>({});
  const [newBrandSpecificationErrors, setNewBrandSpecificationErrors] = useState<Readonly<Record<string, string>>>({});
  const [managingSpecifications, setManagingSpecifications] = useState(false);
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
  const variant = variantSource !== null;
  const variantParent = enableMaterialEngine && variantSource ? items.find(row => row.id === variantSource.id) : undefined;
  const variantBrandIds = variantParent ? new Set(items.flatMap(row => row.brandId && (
    row.id === variantParent.id || (variantParent.materialGroupId && row.materialGroupId === variantParent.materialGroupId)
  ) ? [row.brandId] : [])) : undefined;
  const editingDetails = Boolean(editingId) || variant;
  const originalBrandIds = brandsForType(items, form.materialTypeId);
  const addedBrandIds = form.brandIds.filter(brand => !originalBrandIds.includes(brand));
  const removedBrandIds = originalBrandIds.filter(brand => !form.brandIds.includes(brand));
  const retainEditedBrand = editingId !== null && form.brandIds.includes(form.brandId);
  const showItemDetails = variant || retainEditedBrand || addedBrandIds.length > 0 || (!editingId && (!form.materialTypeId || !originalBrandIds.length));
  const unlinkingBrands = !variant && removedBrandIds.length > 0;
  const options = (kind: typeof OPTION_KINDS[number]) => optionQueries[OPTION_KINDS.indexOf(kind)]!;
  const specificationSource = enableMaterialEngine && canReadSpecifications ? dataSource?.specifications : undefined;
  const specifications = useMaterialSpecifications(specificationSource, form.materialTypeId);
  const activeDefinition = specifications.data?.items.find(entry => entry.status === "active");
  const draftDefinition = canManageSpecifications ? specifications.data?.items.find(entry => entry.status === "draft") : undefined;
  const sameEditedType = editingId !== null && base.form.materialTypeId === form.materialTypeId;
  const usesEditedDefinition = sameEditedType && retainEditedBrand;
  const pinnedDefinitionId = usesEditedDefinition ? base.form.specification?.definitionId : undefined;
  const definition = pinnedDefinitionId
    ? specifications.data?.items.find(entry => entry.id === pinnedDefinitionId)
    : usesEditedDefinition ? undefined : activeDefinition;
  const enteredSpecification = sameEditedType && !usesEditedDefinition ? form.newBrandSpecification : form.specification;
  const formSpecification = enteredSpecification ?? variantSource?.specification;
  const currentValues = formSpecification?.definitionId === definition?.id ? formSpecification?.values ?? {} : {};
  const splitBrandSpecifications = sameEditedType && retainEditedBrand && addedBrandIds.length > 0 && definition?.id !== activeDefinition?.id;
  const newBrandValues = form.newBrandSpecification?.definitionId === activeDefinition?.id ? form.newBrandSpecification?.values ?? {} : {};
  const changedDefinition = !usesEditedDefinition && Boolean(enteredSpecification) && enteredSpecification?.definitionId !== activeDefinition?.id;
  const changedNewBrandDefinition = splitBrandSpecifications && Boolean(form.newBrandSpecification) && form.newBrandSpecification?.definitionId !== activeDefinition?.id;
  const missingPinnedDefinition = Boolean(pinnedDefinitionId && !definition && specifications.isSuccess);
  const definitionLoading = Boolean(specificationSource && form.materialTypeId && specifications.isPending);
  const definitionBlocked = Boolean(specificationSource && form.materialTypeId && (specifications.isError || missingPinnedDefinition));
  const specificationStateBlocksSave = showItemDetails && (definitionLoading || definitionBlocked || changedDefinition || changedNewBrandDefinition);
  const selectedType = options("material_type").data?.items.find(option => option.id === form.materialTypeId);
  const displayedSpecificationKey = sameEditedType && !usesEditedDefinition ? "newBrandSpecification" : "specification";

  function resetForm(saved: MaterialModeItem, nextEditingId: string | null = null) {
    const rows = normalizeKnowledgeMaterialItems((saved.draftRevision ?? saved.activeRevision)!);
    const selected = nextEditingId ? rows.find(row => row.id === nextEditingId) : undefined;
    const next = editFormFor(rows, selected);
    setVariantSource(null); setEditingId(selected?.id ?? null); setAddId(crypto.randomUUID());
    setBase({ form: next, version: saved.version }); setForm(next); setError(null); setConflicted(false);
    setSpecificationErrors({});
    setNewBrandSpecificationErrors({});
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
              queryClient.invalidateQueries({ queryKey: knowledgeQueryKeys.itemLists() }),
              dataSource.invalidateConsumers?.(queryClient)
            ])
          : syncKnowledgeLifecycleMutation(queryClient, saved as KnowledgeItemDetail),
        queryClient.invalidateQueries({ queryKey: knowledgeQueryKeys.materialOptions() }),
        queryClient.invalidateQueries({ queryKey: materialSelectionKeys.all })
      ]);
      onAnnouncement(!itemChange ? "Material brands saved." : itemChange.operation === "add" ? "Material item added." : itemChange.operation === "remove" ? "Material item removed." : "Material item saved.");
    },
    onError: failure => {
      const isMaterialRule = failure instanceof ApiError &&
        ["MATERIAL_CONSUMPTION_IN_USE", "MATERIAL_VARIANT_BRAND_ALREADY_EXISTS"].includes(failure.code);
      const conflict = failure instanceof ApiError && !isMaterialRule && (failure.status === 409 || failure.status === 404);
      setConflicted(conflict);
      setError(conflict ? "This configuration changed elsewhere. Your edits are retained. Load saved values to review the current version." : failure.message);
      if (failure instanceof ApiError && failure.fields) {
        const fieldErrors: Record<string, string> = {};
        const newBrandErrors: Record<string, string> = {};
        for (const [path, message] of Object.entries(failure.fields)) {
          const fieldId = /(?:^|\.)specification\.values\.(.+)$/u.exec(path)?.[1];
          if (!fieldId) continue;
          const target = splitBrandSpecifications && !path.startsWith(`items.${editingId}.`) ? newBrandErrors : fieldErrors;
          target[fieldId] = message;
        }
        setSpecificationErrors(fieldErrors);
        setNewBrandSpecificationErrors(newBrandErrors);
      }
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
    setSpecificationErrors({});
    setNewBrandSpecificationErrors({});
    if (specificationStateBlocksSave) {
      setError("Review the material specifications before saving.");
      return false;
    }
    try {
      const membershipChanged = addedBrandIds.length > 0 || removedBrandIds.length > 0;
      const updateDetailsOnly = retainEditedBrand && !membershipChanged && base.form.materialTypeId === form.materialTypeId;
      const addOneBrand = !editingId && !removedBrandIds.length && addedBrandIds.length === 1;
      let specification = usesEditedDefinition && !specificationSource ? form.specification : undefined;
      if (showItemDetails && definition) {
        const validated = validateMaterialSpecifications(definition, currentValues);
        if (Object.keys(validated.fieldErrors).length) {
          setSpecificationErrors(validated.fieldErrors);
          setError("Complete the required material specifications before saving.");
          return false;
        }
        specification = validated.specification;
      }
      if (variant || updateDetailsOnly || addOneBrand) {
        const brandId = editingDetails ? form.brandId : addedBrandIds[0]!;
        const value = payloadFor({ ...form, brandId, specification }, !dataSource);
        const itemChange: KnowledgeMaterialItemChange = editingId
          ? { operation: "update", id: editingId, value }
          : { operation: "add", id: addId, value, ...(enableMaterialEngine && variantSource ? { variantOfId: variantSource.id } : {}) };
        await saveMutation.mutateAsync({ itemChange, version: base.version });
      } else {
        if (!editingId && !membershipChanged) {
          throw new Error(form.materialTypeId ? "Select a new brand, or use Add variant for an existing brand." : "Enter a description, brand, pack size, MOQ and material type for this item.");
        }
        let newItemDetails: BrandSelection["newItemDetails"];
        let editedItemDetails: BrandSelection["newItemDetails"];
        if (addedBrandIds.length || retainEditedBrand) {
          const { materialTypeId, brandId, ...details } = payloadFor({ ...form, brandId: addedBrandIds[0] ?? form.brandId, specification }, !dataSource);
          newItemDetails = details;
          if (splitBrandSpecifications) {
            editedItemDetails = details;
            const { specification: _pinnedSpecification, ...newDetails } = details;
            const validated = activeDefinition && validateMaterialSpecifications(activeDefinition, newBrandValues);
            if (validated && Object.keys(validated.fieldErrors).length) {
              setNewBrandSpecificationErrors(validated.fieldErrors);
              setError("Complete the specifications for newly added brands before saving.");
              return false;
            }
            newItemDetails = { ...newDetails, ...(validated ? { specification: validated.specification } : {}) };
          }
        }
        await saveMutation.mutateAsync({ version: base.version, brandSelection: {
          materialTypeId: form.materialTypeId, brandIds: form.brandIds, ...(editingId ? { editedItemId: editingId } : {}),
          ...(newItemDetails ? { newItemDetails } : {}), ...(editedItemDetails ? { editedItemDetails } : {})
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
      if (enableMaterialEngine && !row.materialTypeId) {
        setError("Set a material type on the saved item before adding a variant.");
        return;
      }
      resetForm(current);
      const next = formFor(row);
      setVariantSource({ id: row.id, specification: next.specification });
      setForm({ ...next, ...(enableMaterialEngine ? { brandId: "", brandIds: [] } : {}), specification: undefined });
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
      <div className="knowledge-material-option"><MaterialOptionSelect id={`${id}-type`} label="Type of material" kind="material_type" value={form.materialTypeId} query={options("material_type")} createOption={createOption}
        disabled={disabled || Boolean(enableMaterialEngine && variantSource)} canCreate={canCreateOptions} onChange={materialTypeId => {
          const brandIds = brandsForType(items, materialTypeId);
          if (editingId && form.brandId && !brandIds.includes(form.brandId)) brandIds.push(form.brandId);
          if (!editingDetails) {
            setBase(current => ({ ...current, form: { ...current.form, materialTypeId, brandIds } }));
          }
          setForm(current => ({ ...current, materialTypeId, brandIds, newBrandSpecification: undefined, specification: materialTypeId === base.form.materialTypeId ? base.form.specification : undefined }));
          setSpecificationErrors({}); setNewBrandSpecificationErrors({}); setError(null);
        }} />
        {specificationSource && selectedType && <section className="knowledge-material-specification-summary" aria-labelledby={`${id}-type-specifications`}>
          <h4 id={`${id}-type-specifications`}>Material type specifications</h4>
          {definitionLoading ? <p role="status">Loading material specifications…</p>
            : specifications.isError ? <InlineMessage tone="error" role="alert">
              Could not load material specifications. <Button variant="quiet" onClick={() => void specifications.refetch()}>Retry</Button>
            </InlineMessage>
              : <>
                {activeDefinition ? <>
                  <p>Active specification · Version {activeDefinition.revisionNumber}</p>
                  <MaterialSpecificationFieldList fields={activeDefinition.fields} />
                </> : <p>No active specification for this type.</p>}
                {draftDefinition && <p>Draft version {draftDefinition.revisionNumber} awaiting activation.</p>}
                {canManageSpecifications && <div className="knowledge-material-actions">
                  <Button variant={activeDefinition || draftDefinition ? "secondary" : "primary"} disabled={busy}
                    onClick={() => setManagingSpecifications(true)}>{activeDefinition || draftDefinition ? "Manage specifications" : "Add specification"}</Button>
                </div>}
              </>}
        </section>}
      </div>
      {variant
        ? <MaterialOptionSelect id={`${id}-brand`} label="Brand" kind="brand" value={form.brandId} query={options("brand")} createOption={createOption}
            disabled={disabled} canCreate={canCreateOptions} excludedIds={variantBrandIds} onChange={value => change("brandId", value)} />
        : <div><KnowledgeMaterialBrandPicker key={form.materialTypeId} options={options("brand").data?.items ?? []} selected={form.brandIds}
            disabled={disabled || !form.materialTypeId || options("brand").isPending || options("brand").isError}
            canCreate={canCreateOptions} createOption={createOption} onCreating={setCreatingBrand} onChange={ids => change("brandIds", ids)} />
          <OptionQueryState query={options("brand")} label="brands" /></div>}
    </div>
    {showItemDetails && <>
    {missingPinnedDefinition && <InlineMessage tone="error" role="alert">
      The saved specification version is unavailable.{" "}
      <Button variant="quiet" onClick={() => void specifications.refetch()}>Retry</Button>
    </InlineMessage>}
    {changedDefinition && !definitionLoading && !definitionBlocked && <InlineMessage tone="warning" role="status">
      The active specification changed. Review the current fields before saving.{" "}
      <Button variant="quiet" onClick={() => { change(displayedSpecificationKey, undefined); setSpecificationErrors({}); }}>Use current specification</Button>
    </InlineMessage>}
    {definition && !definitionBlocked && !changedDefinition && <MaterialSpecificationFields definition={definition}
      values={currentValues} errors={specificationErrors} disabled={disabled} onChange={(fieldId, value) => {
        change(displayedSpecificationKey, { definitionId: definition.id, values: { ...currentValues, [fieldId]: value } });
        setSpecificationErrors(current => ({ ...current, [fieldId]: "" }));
      }} />}
    {changedNewBrandDefinition && !definitionLoading && !definitionBlocked && <InlineMessage tone="warning" role="status">
      The specification for newly added brands changed. Review the current fields before saving.{" "}
      <Button variant="quiet" onClick={() => { change("newBrandSpecification", undefined); setNewBrandSpecificationErrors({}); }}>Use current specification for new brands</Button>
    </InlineMessage>}
    {splitBrandSpecifications && activeDefinition && !definitionBlocked && !changedNewBrandDefinition && <MaterialSpecificationFields
      definition={activeDefinition} label="New brand specifications" values={newBrandValues} errors={newBrandSpecificationErrors}
      disabled={disabled} onChange={(fieldId, value) => {
        change("newBrandSpecification", { definitionId: activeDefinition.id, values: { ...newBrandValues, [fieldId]: value } });
        setSpecificationErrors(current => ({ ...current, [fieldId]: "" }));
        setNewBrandSpecificationErrors(current => ({ ...current, [fieldId]: "" }));
      }} />}
    <Field id={`${id}-description`} label="Description">{props => <Textarea {...props} ref={descriptionRef} rows={3} maxLength={4000} disabled={disabled} value={form.description} onChange={event => change("description", event.target.value)} />}</Field>
    <div className="knowledge-material-grid">
      <Field id={`${id}-pack`} label="Pack size" hint="Choose a saved size or enter any value, for example 20 kg or Box of 12.">{props => <>
        <Input {...props} list={`${id}-packs`} maxLength={200} disabled={disabled} value={form.packSize} onChange={event => change("packSize", event.target.value)} />
        <datalist id={`${id}-packs`}>{options("pack_size").data?.items.map(option => <option key={option.id} value={option.name} />)}</datalist>
        <OptionQueryState query={options("pack_size")} label="pack sizes" />
      </>}</Field>
      <Field id={`${id}-moq`} label="MOQ (minimum order quantity)" hint="Number of packs.">{props => <Input {...props} inputMode="numeric" disabled={disabled} value={form.minimumOrderQuantity} onChange={event => change("minimumOrderQuantity", event.target.value)} />}</Field>
      {enableMaterialEngine && <>
        <Field id={`${id}-pack-quantity`} label="Pack quantity" hint="Optional. Amount contained in one pack.">{props => <Input {...props} inputMode="decimal" disabled={disabled} value={form.packQuantity} onChange={event => change("packQuantity", event.target.value)} />}</Field>
        <Field id={`${id}-pack-unit`} label="Pack unit" hint="Required when entering a pack quantity.">{props => <Input {...props} maxLength={40} disabled={disabled} value={form.packUnit} onChange={event => change("packUnit", event.target.value)} />}</Field>
      </>}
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
    <div className="knowledge-material-actions"><Button disabled={!dirty || busy || specificationStateBlocksSave || (!editingId && !removedBrandIds.length && items.length >= KNOWLEDGE_MATERIAL_ITEM_LIMIT)} busy={saveMutation.isPending} onClick={() => void saveForm()}>{editingId ? "Save changes" : variant ? "Save variant" : originalBrandIds.length ? "Save brands" : "Add item"}</Button>
      {(editingDetails || removedBrandIds.length > 0 || addedBrandIds.length > 0) ? <Button variant="quiet" disabled={busy} onClick={() => requestAction({ kind: "reset" })}>{editingDetails ? "Cancel editing" : "Cancel changes"}</Button> : null}</div>
    {!editingId && items.length >= KNOWLEDGE_MATERIAL_ITEM_LIMIT ? <p role="status">A Main Line can contain up to {KNOWLEDGE_MATERIAL_ITEM_LIMIT} material items.</p> : null}
    </div> : null}
    {error && !pendingAction && !removeTarget ? <InlineMessage tone="error" role="alert">{error}{conflicted ? <Button variant="secondary" busy={reloading} onClick={() => void loadSaved()}>Discard edits and load saved values</Button> : null}</InlineMessage> : null}
    {!editable ? <><OptionQueryState query={options("brand")} label="brands" /><OptionQueryState query={options("material_type")} label="material types" /></> : null}
    <KnowledgeMaterialItemsTable items={items} brands={options("brand").data?.items ?? []} types={options("material_type").data?.items ?? []}
      specifications={specificationSource}
      renderItemSettings={renderItemSettings}
      showPrices={!dataSource} editable={editable} busy={busy} onAddVariant={id => requestAction({ kind: "variant", id })} onEdit={id => requestAction({ kind: "edit", id })} onRemove={id => requestAction({ kind: "remove", id })} />
    {managingSpecifications && specificationSource && canManageSpecifications && selectedType && <MaterialSpecificationManager
      source={specificationSource} typeId={selectedType.id} typeName={selectedType.name} onClose={() => setManagingSpecifications(false)} />}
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

function MaterialOptionSelect({ id, label, kind, value, query, disabled, canCreate, createOption, excludedIds, onChange }: {
  id: string; label: string; kind: "brand" | "material_type"; value: string; query: OptionQuery;
  disabled: boolean; canCreate: boolean; createOption: typeof createKnowledgeMaterialOption; excludedIds?: ReadonlySet<string>; onChange: (value: string) => void;
}) {
  const queryClient = useQueryClient();
  const selectRef = useRef<HTMLSelectElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const returnFocus = useRef(false);
  const mounted = useRef(true);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [created, setCreated] = useState<KnowledgeMaterialOption[]>([]);
  const available = [...(query.data?.items ?? []), ...created.filter(option => !query.data?.items.some(saved => saved.id === option.id))]
    .filter(option => !excludedIds?.has(option.id));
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
