import { useId, type ReactNode } from "react";
import { MaterialSelectionImage } from "./MaterialSelectionImage";
import type { MaterialSelectionDetail, MaterialSelectionOptionId, MaterialSelectionRound } from "./materialSelectionsApi";

export function ClientMaterialReviewTable({ label, children }: { label: string; children: ReactNode }) {
  return <table className="material-selection-table material-selection-client-table" aria-label={label}>
    <thead><tr><th scope="col">Material type</th><th scope="col">Brand</th><th scope="col">Photo options</th><th scope="col">Action</th></tr></thead>
    <tbody>{children}</tbody>
  </table>;
}

interface RowProps {
  detail: MaterialSelectionDetail;
  round: MaterialSelectionRound;
  chosen?: MaterialSelectionOptionId | null;
  choose?: (optionId: MaterialSelectionOptionId) => void;
  disabled?: boolean;
  onReady?: (imageId: string, ready: boolean) => void;
  children: ReactNode;
}

export function ClientMaterialReviewRow({ detail, round, chosen, choose, disabled, onReady, children }: RowProps) {
  const id = useId();
  const snapshots = round.options.map(option => option.configuredMaterial ?? option.material);
  const [first] = snapshots;
  const sharedType = snapshots.every(material => material?.materialTypeName === first?.materialTypeName);
  const sharedBrand = snapshots.every(material => material?.brandName === first?.brandName);
  const distinctDescriptions = snapshots.some(material => material?.description !== first?.description);
  return <tr>
    <th scope="row">{sharedType ? first?.materialTypeName || "Unspecified" : "See photo options"}</th>
    <td>{sharedBrand ? first?.brandName || "Unspecified" : "See photo options"}</td>
    <td><fieldset className="material-selection-comparison"><legend className="sr-only">{choose ? "Choose one material" : "Material options"}</legend>
      <div className="material-selection-client-photos">{round.options.map((option, index) => {
        const number = option.id === "option-1" ? 1 : 2;
        const material = snapshots[index];
        const label = distinctDescriptions && material?.description || `Option ${number}`;
        const approved = round.selectedOptionId === option.id;
        return <div key={option.id} className="material-selection-option">
          {option.image ? <MaterialSelectionImage projectId={detail.projectId} selectionId={detail.id} image={option.image}
            alt={`Option ${number} material`} onReady={ready => onReady?.(option.image!.id, ready)} /> : <p>Image not provided.</p>}
          {choose ? <label className="material-selection-client-choice"><input type="radio" name={id}
            aria-label={`Select option ${number}${distinctDescriptions && material?.description ? `: ${material.description}` : ""}`}
            checked={chosen === option.id} disabled={disabled || !option.image} onChange={() => choose(option.id)} />{label}</label>
            : <span>{label}{approved && " · Approved material"}</span>}
          {!sharedType && <span>{material?.materialTypeName || "Type unspecified"}</span>}
          {!sharedBrand && <span>{material?.brandName || "Brand unspecified"}</span>}
        </div>;
      })}</div></fieldset></td>
    <td>{children}</td>
  </tr>;
}
