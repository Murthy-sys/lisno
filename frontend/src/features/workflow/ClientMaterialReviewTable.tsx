import { useId, type ReactNode } from "react";
import { MaterialSelectionImage } from "./MaterialSelectionImage";
import type { MaterialSelectionDetail, MaterialSelectionOptionId, MaterialSelectionRound } from "./materialSelectionsApi";

export function ClientMaterialReviewTable({ label, children }: { label: string; children: ReactNode }) {
  return <table role="table" className="material-selection-table material-selection-client-table" aria-label={label}>
    <thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">Material</th><th role="columnheader" scope="col">Brand</th><th role="columnheader" scope="col">Material options</th><th role="columnheader" scope="col">Status</th></tr></thead>
    <tbody role="rowgroup">{children}</tbody>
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
  const materialName = sharedType ? first?.materialTypeName || "Unspecified" : "See photo options";
  const description = !distinctDescriptions && first?.description;
  return <tr role="row">
    <th role="rowheader" scope="row" aria-labelledby={`${id}-material`} aria-describedby={description ? `${id}-description` : undefined}>
      <span className="material-selection-review-identity">
        <svg className="material-selections-heading-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="m12 3 9 5-9 5-9-5 9-5ZM3 12l9 5 9-5M3 16l9 5 9-5" /></svg>
        <span><span id={`${id}-material`}>{materialName}</span>{description && <span className="material-selection-review-description" id={`${id}-description`}>{description}</span>}</span>
      </span>
    </th>
    <td role="cell" className="material-selection-client-brand"><span>{sharedBrand ? first?.brandName || "Unspecified" : "See photo options"}</span></td>
    <td role="cell"><fieldset className="material-selection-comparison"><legend className="sr-only">{choose ? "Choose one material" : "Material options"}</legend>
      <div className="material-selection-client-photos">{round.options.map((option, index) => {
        const number = option.id === "option-1" ? 1 : 2;
        const material = snapshots[index];
        const label = distinctDescriptions && material?.description || `Option ${number}`;
        const approved = round.selectedOptionId === option.id;
        return <div key={option.id} className={`material-selection-option${approved ? " material-selection-option--approved" : ""}`}>
          {option.image ? <MaterialSelectionImage projectId={detail.projectId} selectionId={detail.id} image={option.image}
            alt={`Option ${number} material`} onReady={ready => onReady?.(option.image!.id, ready)} /> : <p>Image not provided.</p>}
          {choose ? <label className="material-selection-client-choice"><input type="radio" name={id}
            aria-label={`Select option ${number}${distinctDescriptions && material?.description ? `: ${material.description}` : ""}`}
            checked={chosen === option.id} disabled={disabled || !option.image} onChange={() => choose(option.id)} />{label}</label>
            : <span>{label}</span>}
          {approved && <span className="material-selection-approved-label"><span aria-hidden="true">✓ </span>Approved material</span>}
          {!sharedType && <span>{material?.materialTypeName || "Type unspecified"}</span>}
          {!sharedBrand && <span>{material?.brandName || "Brand unspecified"}</span>}
        </div>;
      })}</div></fieldset></td>
    <td role="cell">{round.status === "approved" ? <div className="material-selection-client-status--approved">{children}</div> : children}</td>
  </tr>;
}
