import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type {
  MaterialConfigurationDetails, MaterialNameOption, MaterialProductDetails, MaterialUnitOption
} from "../../../../shared/knowledge/materialDetails";
import { Button } from "../../components/ui/Button";
import { Field, Input, Select } from "../../components/ui/Field";
import { InlineMessage } from "../../components/ui/InlineMessage";
import { SearchCombobox } from "../../components/ui/SearchCombobox";
import type { KnowledgeMaster } from "./knowledgeTypes";
import type { KnowledgeCreateMasterInput } from "./knowledgeApi";
import { KnowledgeMasterEditorDialog } from "./KnowledgeMasterEditorDialog";

export interface MaterialDetailsDataSource {
  key: readonly unknown[];
  names: (filters?: { id?: string; search?: string; categoryId?: string; materialTypeId?: string }) => Promise<{ items: readonly MaterialNameOption[] }>;
  units: () => Promise<{ items: readonly MaterialUnitOption[] }>;
  createUnit?: (input: KnowledgeCreateMasterInput) => Promise<KnowledgeMaster>;
  createName: (input: Pick<MaterialNameOption, "name" | "categoryId" | "materialTypeId">) => Promise<MaterialNameOption>;
  upload: (mainLineId: string, file: File) => Promise<{ id: string; filename: string }>;
  download: (mainLineId: string, id: string) => Promise<{ blob: Blob; filename: string | undefined }>;
}

export function MaterialFormSection({ title, children }: { title: string; children: ReactNode }) {
  return <div className="material-form-section">
    <h4>{title}</h4>
    {children}
  </div>;
}

export function useMaterialUnits(source: MaterialDetailsDataSource | undefined) {
  return useQuery({
    queryKey: [...(source?.key ?? []), "units"],
    queryFn: () => source!.units(),
    enabled: Boolean(source)
  });
}

type DetailProps = {
  source: MaterialDetailsDataSource;
  mainLineId: string;
  disabled: boolean;
  details: MaterialConfigurationDetails;
  change: (details: MaterialConfigurationDetails, materialTypeId?: string) => void;
  onUploading?: (delta: number) => void;
};

export function MaterialInformationFields({ source, mainLineId, disabled, details, change,
  materialTypeId, masterPairActive, canManageMasters, canCreateMaterialNames = canManageMasters, onUploading, compact = false, leadingFields, brands }: DetailProps & {
  materialTypeId: string;
  compact?: boolean;
  leadingFields?: ReactNode;
  brands?: ReactNode;
  masterPairActive: boolean;
  canManageMasters: boolean;
  canCreateMaterialNames?: boolean;
}) {
  const [creatingName, setCreatingName] = useState(false);
  return <fieldset disabled={disabled || creatingName} className={compact ? "material-information-grid" : "knowledge-material-grid"}>
    {leadingFields}
    <MaterialNameFields key={JSON.stringify([details.categoryId, materialTypeId])}
      source={source} details={details} change={change} materialTypeId={materialTypeId}
      masterPairActive={masterPairActive} canCreateMaterialNames={canCreateMaterialNames}
      compact={compact} onPendingChange={setCreatingName} />
    <TextField label="Material Code / SKU" value={details.sku} change={sku => change({ ...details, sku })} />
    <div className={compact ? "material-unit-fields" : "material-fields-pass-through"}><MaterialUnitSelect source={source} label="Material Unit" value={details.materialUnitId}
      canCreate={canManageMasters} disabled={disabled}
      onChange={materialUnitId => change({ ...details, materialUnitId })} /></div>
    {compact && <div className="material-information-brands">{brands}</div>}
    <MaterialAttachmentField source={source} mainLineId={mainLineId} disabled={disabled} label="Material Image" image compact={compact}
      value={details.imageId} change={imageId => change({ ...details, imageId })} onUploading={onUploading} />
  </fieldset>;
}

function MaterialNameFields({ source, details, change, materialTypeId, masterPairActive, canCreateMaterialNames, compact, onPendingChange }: {
  source: MaterialDetailsDataSource;
  details: MaterialConfigurationDetails;
  change: DetailProps["change"];
  materialTypeId: string;
  masterPairActive: boolean;
  canCreateMaterialNames: boolean;
  compact: boolean;
  onPendingChange: (pending: boolean) => void;
}) {
  const mounted = useRef(true);
  const [query, setQuery] = useState("");
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const [selected, setSelected] = useState<MaterialNameOption | null>(null);
  const [search, setSearch] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), 180);
    return () => clearTimeout(timer);
  }, [query]);
  const canChooseMaterial = masterPairActive;
  const namesKey = [...source.key, "names", details.categoryId, materialTypeId, search];
  const names = useQuery({
    queryKey: namesKey,
    queryFn: () => source.names({ search: search || undefined, materialTypeId, categoryId: details.categoryId }),
    enabled: canChooseMaterial
  });
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);
  const client = useQueryClient();
  const currentName = useQuery({
    queryKey: [...source.key, "name", details.materialId],
    queryFn: () => source.names({ id: details.materialId }),
    enabled: Boolean(details.materialId && selected?.id !== details.materialId)
  });
  const materialName = selected?.id === details.materialId ? selected
    : currentName.data?.items[0] ?? names.data?.items.find(item => item.id === details.materialId);
  const matching = (names.data?.items ?? []).filter(item =>
    (!details.categoryId || item.categoryId === details.categoryId) &&
    (!materialTypeId || item.materialTypeId === materialTypeId) &&
    (!query || item.name.toLowerCase().includes(query.toLowerCase()))
  );
  const create = useMutation({
    mutationFn: async () => {
      if (!canChooseMaterial || !details.categoryId || !materialTypeId) return;
      const created = await source.createName({ name: newName.trim(), categoryId: details.categoryId, materialTypeId });
      client.setQueryData<{ items: readonly MaterialNameOption[] }>(namesKey, current => ({
        items: [...(current?.items ?? []).filter(item => item.id !== created.id), created]
      }));
      void client.invalidateQueries({ queryKey: [...source.key, "names"] });
      if (mounted.current) {
        change({ ...details, materialId: created.id });
        setSelected(created);
        setQuery(created.name);
        setCreating(false);
        setNewName("");
      }
    }
  });
  useEffect(() => {
    onPendingChange(create.isPending);
    return () => onPendingChange(false);
  }, [create.isPending, onPendingChange]);
  return <div className={compact ? "material-name-fields" : "material-fields-pass-through"}>
    <SearchCombobox label="Material Name" disabled={!canChooseMaterial} placeholder={canChooseMaterial ? "Search material names" : "Select an active category and matching type first"} value={materialName ?? null} items={matching} query={query || materialName?.name || ""}
      itemKey={item => item.id} itemLabel={item => item.name} renderItem={item => item.name} onQueryChange={setQuery}
      onChange={item => {
        setSelected(item);
        change({ ...details, materialId: item?.id, categoryId: item?.categoryId ?? details.categoryId }, item?.materialTypeId);
      }}
      loading={names.isPending} error={names.error ? "Material names could not be loaded." : undefined} onRetry={() => void names.refetch()} />
    {canCreateMaterialNames && <div className="knowledge-material-actions">
      <Button variant="quiet" disabled={!canChooseMaterial}
        onClick={() => { setCreating(true); setNewName(""); create.reset(); }}>Add material name</Button>
    </div>}
    {creating && <>
      <TextField label="New material name" value={newName} change={value => setNewName(value ?? "")} />
      <div className="knowledge-material-actions">
        <Button variant="secondary" disabled={!newName.trim()} onClick={() => create.mutate()}>Save option</Button>
        <Button variant="quiet" onClick={() => setCreating(false)}>Cancel</Button>
      </div>
      {create.error && <InlineMessage role="alert" tone="error">{create.error.message}</InlineMessage>}
    </>}
    </div>;
}

export function MaterialProductFields({ label, product, change, source, mainLineId, disabled, onUploading }: {
  label: string;
  product: MaterialProductDetails;
  change: (value: MaterialProductDetails) => void;
  source: MaterialDetailsDataSource;
  mainLineId: string;
  disabled: boolean;
  onUploading?: (delta: number) => void;
}) {
  const lists = [["sizes", "Available sizes"], ["finishes", "Available finishes"], ["variants", "Available variants"]] as const;
  return <details className="ui-expansion-panel material-product-fields">
    <summary className="ui-expansion-trigger">Product details for {label}</summary>
    <fieldset disabled={disabled} className="knowledge-material-grid">
      {lists.map(([key, field]) => <ListField key={key} label={field} value={product[key]} change={value => change({ ...product, [key]: value })} />)}
      <MaterialAttachmentField source={source} mainLineId={mainLineId} disabled={disabled} label="Product catalogue" documentOnly value={product.catalogueId}
        change={catalogueId => change({ ...product, catalogueId })} onUploading={onUploading} />
      <WholeNumberField label="Product warranty (months)" value={product.warrantyMonths} change={warrantyMonths => change({ ...product, warrantyMonths })} />
    </fieldset>
  </details>;
}

export function MaterialAttachmentField({ source, mainLineId, disabled, label, value, change, image, documentOnly, onUploading, compact = false }: {
  source: MaterialDetailsDataSource;
  mainLineId: string;
  disabled: boolean;
  label: string;
  value?: string;
  change: (id?: string) => void;
  compact?: boolean;
  image?: boolean;
  documentOnly?: boolean;
  onUploading?: (delta: number) => void;
}) {
  const id = useId();
  const [fileName, setFileName] = useState("");
  const [previewImage, setPreviewImage] = useState<{ id: string; url: string } | null>(null);
  useEffect(() => () => { if (previewImage) URL.revokeObjectURL(previewImage.url); }, [previewImage]);
  const changeRef = useRef(change);
  const mounted = useRef(false);
  changeRef.current = change;
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const upload = useMutation({ mutationFn: (file: File) => source.upload(mainLineId, file),
    onMutate: () => { onUploading?.(1); },
    onSettled: () => { onUploading?.(-1); },
    onSuccess: (file, uploaded) => { if (mounted.current) { setFileName(file.filename); changeRef.current(file.id);
      if (compact && image && ["image/png", "image/jpeg", "image/webp"].includes(uploaded.type)) setPreviewImage({ id: file.id, url: URL.createObjectURL(uploaded) });
    } }
  });
  const download = useMutation({ mutationFn: (attachmentId: string) => source.download(mainLineId, attachmentId),
    onSuccess: ({ blob, filename }) => {
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename || fileName || label;
      try { document.body.append(anchor); anchor.click(); }
      finally { anchor.remove(); setTimeout(() => URL.revokeObjectURL(url), 1_000); }
    }
  });
  return <div className={compact ? "material-image-field" : undefined}>
    {previewImage && previewImage.id === value && <img className="material-image-preview" src={previewImage.url} alt="Selected material" />}
    <Field id={id} label={label} error={upload.error?.message ?? download.error?.message}>{props => <Input {...props}
      type="file" accept={image ? "image/png,image/jpeg,image/webp" : documentOnly ? "application/pdf" : "application/pdf,image/png,image/jpeg,image/webp"}
      disabled={disabled || upload.isPending} onChange={event => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (file) upload.mutate(file);
      }} />}</Field>
    {upload.isPending && <p role="status">Uploading…</p>}
    {value && <div className="knowledge-material-actions">
      <Button variant="quiet" disabled={download.isPending} onClick={() => download.mutate(value)}>{fileName || `Download ${label}`}</Button>
      <Button variant="quiet" disabled={disabled || upload.isPending} onClick={() => { setFileName(""); setPreviewImage(null); change(); }}>Remove attachment</Button>
    </div>}
  </div>;
}

export function MaterialUnitSelect({ source, label, value, canCreate, disabled, onChange }: {
  source: MaterialDetailsDataSource;
  label: "Material Unit" | "Pack Unit";
  value?: string;
  canCreate?: boolean;
  disabled?: boolean;
  onChange: (id?: string) => void;
}) {
  const units = useMaterialUnits(source);
  const client = useQueryClient();
  const [adding, setAdding] = useState(false);
  return <>
    <StringSelect label={label} value={value} disabled={disabled || !units.isSuccess}
      options={units.data?.items ?? []} addLabel={canCreate ? "Add unit" : undefined} onAdd={() => setAdding(true)} onChange={onChange} />
    {units.isError && <InlineMessage role="alert" tone="error">
      Units could not be loaded. <Button variant="quiet" onClick={() => void units.refetch()}>Retry</Button>
    </InlineMessage>}
    {adding && <KnowledgeMasterEditorDialog masterType="uoms" quickAdd create={source.createUnit} usage={source.createUnit ? "procurement" : "configuration"} onClose={() => setAdding(false)}
      onSaved={unit => {
        const option: MaterialUnitOption = {
          id: unit.id, name: unit.name, code: unit.code, decimalScale: unit.decimalScale ?? 0,
          purposes: unit.purposes, dimension: unit.dimension, baseFactor: unit.baseFactor
        };
        const key = [...source.key, "units"];
        client.setQueryData<{ items: readonly MaterialUnitOption[] }>(key, previous => ({
          items: [...(previous?.items ?? []).filter(item => item.id !== option.id), option]
        }));
        onChange(option.id);
        void client.invalidateQueries({ queryKey: key });
      }} />}
  </>;
}

const addOptionValue = "__add_configuration_option__";

function StringSelect({ label, value, options, onChange, disabled, addLabel, onAdd }: {
  label: string;
  value?: string;
  options: readonly { id: string; name: string; code?: string }[];
  onChange: (value?: string) => void;
  disabled?: boolean;
  addLabel?: string;
  onAdd?: () => void;
}) {
  const id = useId();
  return <Field id={id} label={label}>{props => <Select {...props} disabled={disabled} value={value ?? ""}
    onChange={event => {
      if (event.target.value === addOptionValue) onAdd?.();
      else onChange(event.target.value || undefined);
    }}>
    {addLabel && <option value={addOptionValue}>{addLabel}</option>}
    <option value="">Select {label.toLowerCase()}</option>
    {value && !options.some(option => option.id === value) && <option value={value}>Current saved selection</option>}
    {options.map(option => <option key={option.id} value={option.id}>{option.name}{option.code ? ` (${option.code})` : ""}</option>)}
  </Select>}</Field>;
}

function TextField({ label, value, change }: {
  label: string; value?: string; change: (value?: string) => void;
}) {
  const id = useId();
  return <Field id={id} label={label}>{props => <Input {...props} maxLength={200} value={value ?? ""}
    onChange={event => change(event.target.value || undefined)} />}</Field>;
}

function ListField({ label, value, change }: { label: string; value?: readonly string[]; change: (value: string[]) => void }) {
  const id = useId();
  const [draft, setDraft] = useState(value?.join(", ") ?? "");
  return <Field id={id} label={label} hint="Use commas to separate entries.">{props => <Input {...props} value={draft} maxLength={2000} onChange={event => {
    const next = event.target.value;
    setDraft(next);
    change([...new Set(next.split(",").map(item => item.trim()).filter(Boolean))]);
  }} />}</Field>;
}

export function WholeNumberField({ label, value, change }: { label: string; value?: number; change: (value?: number) => void }) {
  const id = useId();
  return <Field id={id} label={label}>{props => <Input {...props} inputMode="numeric" value={value ?? ""} onChange={event => {
    const next = event.target.value;
    if (/^\d*$/u.test(next) && Number.isSafeInteger(Number(next))) change(next ? Number(next) : undefined);
  }} />}</Field>;
}
