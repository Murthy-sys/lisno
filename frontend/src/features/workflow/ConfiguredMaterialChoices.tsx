import type { MaterialSelectionConfiguredRow, MaterialSelectionConfiguredSnapshot, MaterialSelectionOption, MaterialSelectionOptionId } from "./materialSelectionsApi";

export const materialOptionSlots = ["option-1", "option-2"] as const;
export type MaterialChoices = Record<MaterialSelectionOptionId, string>;

export function initialMaterialChoices(rows: MaterialSelectionConfiguredRow[], options: MaterialSelectionOption[] = []): MaterialChoices {
  const selectable = rows.filter(row => row.selectable);
  const existing = Object.fromEntries(materialOptionSlots.map(id => {
    const materialId = options.find(option => option.id === id)?.materialItemId;
    return [id, selectable.some(row => row.id === materialId) ? materialId : ""];
  })) as MaterialChoices;
  if (selectable.length === 2) for (const id of materialOptionSlots) {
    if (!existing[id]) existing[id] = selectable.find(row => !Object.values(existing).includes(row.id))?.id ?? "";
  }
  return existing;
}
export function sameConfiguredMaterial(snapshot: MaterialSelectionConfiguredSnapshot | null | undefined, row: MaterialSelectionConfiguredRow | undefined) {
  return Boolean(snapshot && row?.selectable && snapshot.id === row.id && snapshot.description === row.description &&
    snapshot.brandName === row.brandName && snapshot.materialTypeName === row.materialTypeName && snapshot.packSize === row.packSize && snapshot.minimumOrderQuantity === row.minimumOrderQuantity &&
    snapshot.specificationFingerprint === row.specificationFingerprint);
}
export function ConfiguredMaterialFacts({ material }: { material: Pick<MaterialSelectionConfiguredRow, "description" | "brandName" | "materialTypeName" | "packSize" | "minimumOrderQuantity"> }) {
  return <span className="material-selection-facts"><strong>{material.description ?? "Description not set"}</strong>
    <span>{material.brandName ?? "Brand not set"} · {material.materialTypeName ?? "Material type not set"}</span>
    <span>Pack size: {material.packSize ?? "Not set"} · MOQ: {material.minimumOrderQuantity ?? "Not set"}</span>
  </span>;
}
export function ConfiguredMaterialChoices({ rows, choices, disabled, onChange }: {
  rows: MaterialSelectionConfiguredRow[]; choices: MaterialChoices; disabled: boolean; onChange: (next: MaterialChoices) => void;
}) {
  const selectableCount = rows.filter(row => row.selectable).length;
  if (rows.length === 2 && selectableCount === 2) return null;
  const selected = materialOptionSlots.map(id => choices[id]);
  function toggle(materialId: string, checked: boolean) {
    const next = { ...choices };
    const slot = materialOptionSlots.find(id => checked ? !next[id] : next[id] === materialId);
    if (!slot) return;
    next[slot] = checked ? materialId : ""; onChange(next);
  }
  return <fieldset className="material-selection-saved-materials" disabled={disabled}><legend>Saved materials</legend>
    {!rows.length ? <p>No saved materials. Add two materials to this Main Line in Configuration.</p> : <>
      {selectableCount > 2 ? <p className="material-selection-hint">Choose two materials for the Client.</p> : selectableCount < 2 ? <p className="material-selection-hint">Two selectable materials are needed. Update this Main Line in Configuration.</p> : null}
      <div className="material-selection-saved-list">{rows.map(row => {
        const index = selected.indexOf(row.id); const checked = index !== -1;
        return <div key={row.id} className="material-selection-saved-row">
          {selectableCount > 2 ? <label className="material-selection-material-choice"><input type="checkbox" aria-label={`Select ${row.description ?? "unnamed material"}${row.brandName ? ` · ${row.brandName}` : ""}`} checked={checked} disabled={disabled || !row.selectable || !checked && selected.every(Boolean)} onChange={event => toggle(row.id, event.target.checked)} />
            <span>{row.description ?? "Description not set"}{row.brandName ? ` · ${row.brandName}` : ""}</span></label> : <span>{row.description ?? "Description not set"}</span>}
          {checked ? <span className="material-selection-slot-label">Option {index + 1}</span> : null}
          {row.issues.length ? <ul className="material-selection-row-issues">{row.issues.map((issue, i) => <li key={i}>{issue}</li>)}</ul> : null}
        </div>;
      })}</div>
    </>}
  </fieldset>;
}
