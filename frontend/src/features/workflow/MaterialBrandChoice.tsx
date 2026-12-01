import { useEffect, useRef, useState, type ReactNode } from "react";
import { ApiError } from "../../api/client";
import { Button } from "../../components/ui/Button";
import { prepareMaterialSelectionRow, type MaterialSelectionDetail, type MaterialSelectionRowDetail, type MaterialSelectionRowPrepareCommand } from "./materialSelectionsApi";

interface Props {
  detail: MaterialSelectionDetail;
  variants: MaterialSelectionRowDetail[];
  typeName: string;
  disabled: boolean;
  designerLayout?: boolean;
  onSaved: (detail: MaterialSelectionDetail) => Promise<void>;
  onRefresh: () => Promise<unknown>;
  renderRow: (selected: MaterialSelectionRowDetail, brandCell: (busy: boolean) => ReactNode, changing: boolean) => ReactNode;
}

export function MaterialBrandChoice({ detail, variants, typeName, disabled, designerLayout, onSaved, onRefresh, renderRow }: Props) {
  const selected = variants.find(row => row.selectedForType);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState<{ id: string; command: MaterialSelectionRowPrepareCommand } | null>(null);
  const mounted = useRef(true);
  const lock = useRef(false);
  const picker = useRef<HTMLSelectElement>(null);
  const restoreFocus = useRef<string | null>(null);
  useEffect(() => {
    if (busy || !restoreFocus.current) return;
    if (document.activeElement === document.body) picker.current?.focus();
    restoreFocus.current = null;
  }, [busy, selected?.materialItemId]);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  async function persist(id: string, command: MaterialSelectionRowPrepareCommand) {
    if (disabled || lock.current) return;
    lock.current = true;
    if (document.activeElement === picker.current) restoreFocus.current = id;
    setBusy(true);
    setError("");
    try {
      const saved = await prepareMaterialSelectionRow(detail.projectId, detail.id, id, command);
      if (!mounted.current) return;
      if (!saved.materialRows?.some(row => row.materialItemId === id && row.generation === command.generation &&
        row.materialTypeId === variants[0]?.materialTypeId && row.selectedForType)) {
        throw new ApiError(409, "MATERIAL_BRAND_CHANGED", "The brand selection changed. Review the current selection.");
      }
      setRetry(null);
      await onSaved(saved);
    } catch (cause) {
      if (!mounted.current) return;
      if (!(cause instanceof ApiError) || cause.status === 0 || cause.status === 408 || cause.status >= 500) {
        setRetry({ id, command });
        setError("The brand change could not be confirmed.");
      } else {
        setRetry(null);
        setError(cause.message);
        await onRefresh();
      }
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  const choices = variants.map(row => {
    const material = detail.configuredMaterials?.find(item => item.id === row.materialItemId);
    return { row, brand: material?.brandName ?? "Brand unavailable", material };
  });
  const canSwitch = variants.some(row => row.availableActions.includes("select_brand"));
  function brandCell(uploadBusy: boolean) {
    return <>
      <select ref={picker} className="ui-control material-selection-brand" aria-label={`Brand for ${typeName}`}
        disabled={disabled || busy || uploadBusy || Boolean(retry) || !canSwitch} value={selected?.materialItemId ?? ""}
        onChange={event => {
          const row = variants.find(option => option.materialItemId === event.target.value);
          if (row?.sourceToken && row.availableActions.includes("select_brand")) {
            void persist(row.materialItemId, { expectedVersion: row.version, generation: row.generation, sourceToken: row.sourceToken, idempotencyKey: crypto.randomUUID(), selectBrand: true });
          }
        }}>
        {!selected && <option value="">{canSwitch ? "Select brand" : "Brand unavailable"}</option>}
        {choices.map(({ row, brand, material }) => {
          const sameBrand = choices.filter(choice => choice.brand === brand);
          const label = sameBrand.length > 1 ? [brand, material?.description, material?.packSize].filter(Boolean).join(" · ") : brand;
          return <option key={row.materialItemId} value={row.materialItemId}
            disabled={!row.selectedForType && !row.availableActions.includes("select_brand")}>{label}</option>;
        })}
      </select>
      {error && <p role="alert">{error}</p>}
      {retry && <Button variant="secondary" size="compact" disabled={disabled || busy} onClick={() => void persist(retry.id, retry.command)}>Retry brand selection</Button>}
    </>;
  }

  if (selected) return renderRow(selected, brandCell, busy || Boolean(retry));
  const issues = [...new Set(variants.flatMap(row => row.issues))];
  return <tr>
    <th scope="row">{typeName}</th><td>{brandCell(false)}{issues.length > 0 && <p>{issues.join(" ")}</p>}</td>
    <td data-label="Photos / Reference"><Button variant="secondary" size="compact" className={designerLayout ? "material-selection-upload" : undefined} disabled>Upload photos</Button></td>
    <td data-label="Uploaded images">{designerLayout && <span className="material-selection-empty-images">No images yet</span>}</td>
    <td data-label="Action"><Button size="compact" className={designerLayout ? "material-selection-send" : undefined} disabled>Send to Client</Button></td>
  </tr>;
}
