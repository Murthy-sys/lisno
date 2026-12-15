import { useState } from "react";
import type { MaterialSpecificationList } from "../../../../shared/knowledge/materialConfigurationEngine";
import type { MaterialWorkbookTemplateType } from "../../../../shared/knowledge/materialConfigurationWorkbook";
import { apiClient } from "../../api/client";
import { Button } from "../../components/ui/Button";
import { InlineMessage } from "../../components/ui/InlineMessage";
import { MaterialMasterSelect } from "../ai-estimator-knowledge/MaterialMasterSelect";
import { materialMasterApi, type MaterialMasterOption } from "../ai-estimator-knowledge/materialMasterApi";

export type MaterialWorkbookTypeSelection = { category: MaterialMasterOption; type: MaterialMasterOption };
const maximumTypes = 20;

async function templateTypeFor({ type, category }: MaterialWorkbookTypeSelection): Promise<MaterialWorkbookTemplateType> {
  const [currentType, currentCategory, definitions] = await Promise.all([
    materialMasterApi.list({ kind: "material_type", selectedId: type.id, limit: 1 }),
    materialMasterApi.list({ kind: "material_category", selectedId: category.id, limit: 1 }),
    apiClient.get<MaterialSpecificationList>(
      "/procurement/material-configuration/material-types/" + encodeURIComponent(type.id) + "/specifications",
      { showGlobalLoader: false }
    )
  ]);
  const resolvedType = currentType.selected;
  const resolvedCategory = currentCategory.selected;
  if (!resolvedType?.active || !resolvedCategory?.active || resolvedType.categoryId !== resolvedCategory.id) {
    throw new Error("The category or type for " + type.name + " changed. Remove it and select the current type.");
  }
  const definition = definitions.items.find(item => item.status === "active" && item.categoryId === category.id)
    ?? definitions.items.find(item => item.status === "active" && !item.categoryId);
  const fields = definition?.fields.filter(field => field.active !== false) ?? [];
  return {
    materialCategoryId: resolvedCategory.id, materialCategory: resolvedCategory.name,
    materialTypeId: resolvedType.id, materialType: resolvedType.name,
    specificationReferences: fields.map(field => ({
      materialCategory: resolvedCategory.name, materialType: resolvedType.name, version: definition?.revisionNumber,
      group: field.groupLabel, key: field.id, label: field.label, scope: field.scope ?? "material", format: field.kind,
      allowedValues: field.choices?.map(choice => choice.label), allowCustomValues: field.allowCustomValues, unit: field.unit, required: field.required
    }))
  };
}

export async function resolveMaterialWorkbookTemplateTypes(selected: readonly MaterialWorkbookTypeSelection[]) {
  return Promise.all(selected.map(templateTypeFor));
}

export function MaterialWorkbookTypeFilter({ downloading, onDownload, selection, onSelectionChange }: {
  downloading: boolean;
  onDownload: (types: readonly MaterialWorkbookTemplateType[]) => Promise<void>;
  selection?: readonly MaterialWorkbookTypeSelection[];
  onSelectionChange?: (selection: readonly MaterialWorkbookTypeSelection[]) => void;
}) {
  const [category, setCategory] = useState<MaterialMasterOption | null>(null);
  const [type, setType] = useState<MaterialMasterOption | null>(null);
  const [localSelection, setLocalSelection] = useState<readonly MaterialWorkbookTypeSelection[]>([]);
  const selected = selection ?? localSelection;
  const setSelected = (next: readonly MaterialWorkbookTypeSelection[]) => {
    setLocalSelection(next);
    onSelectionChange?.(next);
  };
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState("");
  const busy = downloading || preparing;
  const allowed = category && type && type.categoryId === category.id &&
    selected.length < maximumTypes && !selected.some(item => item.type.id === type.id);

  async function download() {
    setError("");
    setPreparing(true);
    try {
      await onDownload(await resolveMaterialWorkbookTemplateTypes(selected));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not load the selected types. Try again.");
    } finally {
      setPreparing(false);
    }
  }

  return <div className="material-workbook__guide">
    <p>Choose up to {maximumTypes} types to include their published specifications in the template.</p>
    <div className="knowledge-material-grid">
      <MaterialMasterSelect kind="material_category" value={category?.id} disabled={busy} label="Template Material Category"
        onChange={next => {
          if (next?.id !== category?.id) setType(null);
          setCategory(next);
        }} />
      <MaterialMasterSelect kind="material_type" categoryId={category?.id} value={type?.id} disabled={busy}
        label="Template Material Type" onChange={setType} />
    </div>
    <Button type="button" variant="quiet" disabled={busy || !allowed} onClick={() => {
      if (allowed && category && type) {
        setSelected([...selected, { category, type }]);
        setType(null);
      }
    }}>Add type to template</Button>
    {selected.length > 0 && <ul aria-label="Types selected for template">
      {selected.map(item => <li key={item.type.id}>
        {item.category.name} / {item.type.name}{" "}
        <Button type="button" variant="quiet" size="compact" disabled={busy} aria-label={"Remove " + item.type.name}
          onClick={() => setSelected(selected.filter(selectedType => selectedType.type.id !== item.type.id))}>Remove</Button>
      </li>)}
    </ul>}
    {selected.length > 0 && <Button type="button" variant="quiet" disabled={busy} onClick={() => {
      setSelected([]);
      setCategory(null);
      setType(null);
      setError("");
    }}>Clear type filter</Button>}
    {error && <InlineMessage tone="error" role="alert">{error}</InlineMessage>}
    <Button type="button" variant="secondary" busy={preparing} disabled={busy || !selected.length}
      onClick={() => void download()}>Download selected-types template</Button>
  </div>;
}
