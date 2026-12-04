import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import type { MaterialConsumptionRule } from "../../../../shared/knowledge/materialConfigurationEngine";
import { ApiError } from "../../api/client";
import { Button } from "../../components/ui/Button";
import { Dialog } from "../../components/ui/Dialog";
import { Field, Input } from "../../components/ui/Field";
import { InlineMessage } from "../../components/ui/InlineMessage";
import { canonicalMaterialDecimal } from "../ai-estimator-knowledge/KnowledgeMaterialSpecifications";
import type { KnowledgeMaterialItem } from "../ai-estimator-knowledge/knowledgeTypes";
import { procurementMaterialApi, procurementMaterialKeys, type ProcurementMaterialDetail } from "./procurementMaterialConfigurationApi";

interface Props {
  item: KnowledgeMaterialItem;
  mainLine: ProcurementMaterialDetail;
  disabled: boolean;
  onSaved: (item: ProcurementMaterialDetail) => Promise<void>;
}

export function ProcurementMaterialItemSettings({ item, mainLine, disabled, onSaved }: Props) {
  const [open, setOpen] = useState(false);
  const revision = mainLine.draftRevision ?? mainLine.activeRevision;
  if (!revision) return null;
  const workUom = revision.workUomId && revision.workUomLabel ? { id: revision.workUomId, label: revision.workUomLabel } : undefined;

  return <section className="knowledge-material-row-settings" aria-label="Consumption">
    <h4>Consumption</h4>
    {item.consumption
      ? <p>{item.consumption.unitsPerWorkUnit} {item.consumption.materialUnit} per {workUom?.id === item.consumption.workUomId ? workUom.label : "configured work unit"}</p>
      : <p>No consumption rule saved.</p>}
    {!workUom && <p>Save a work unit in the Main Line overview to configure consumption.</p>}
    <Button variant="secondary" size="compact" disabled={disabled || (!workUom && !item.consumption)} onClick={() => setOpen(true)}>{item.consumption ? "Edit consumption" : "Set consumption"}</Button>
    {open && <ConsumptionDialog item={item} mainLine={mainLine} revisionId={revision.id} workUom={workUom} disabled={disabled} onSaved={onSaved} onClose={() => setOpen(false)} />}
  </section>;
}

function ConsumptionDialog({ item, mainLine, revisionId, workUom, disabled, onSaved, onClose }: Props & {
  revisionId: string;
  workUom?: { id: string; label: string };
  onClose: () => void;
}) {
  const id = useId();
  const client = useQueryClient();
  const [expectedVersion] = useState(mainLine.version);
  const [quantity, setQuantity] = useState(item.consumption?.unitsPerWorkUnit ?? "");
  const [unit, setUnit] = useState(item.packQuantity?.unit ?? item.consumption?.materialUnit ?? "");
  const [validationError, setValidationError] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const mutation = useMutation({
    mutationFn: (consumption: MaterialConsumptionRule | null) =>
      procurementMaterialApi.saveConsumption(mainLine.mainLineId, revisionId, item.id, expectedVersion, consumption),
    onSuccess: async saved => {
      await onSaved(saved);
      onClose();
    }
  });
  const stale = expectedVersion !== mainLine.version || (mutation.error instanceof ApiError && mutation.error.status === 409);
  const changed = quantity !== (item.consumption?.unitsPerWorkUnit ?? "") || unit !== (item.packQuantity?.unit ?? item.consumption?.materialUnit ?? "");
  const blocked = disabled || stale || mutation.isPending;
  function save() {
    if (blocked || !workUom) return;
    const value = canonicalMaterialDecimal(quantity.trim());
    if (!value || value === "0" || !unit.trim()) {
      setValidationError("Enter a positive decimal quantity and a material unit.");
      return;
    }
    setValidationError(null);
    mutation.mutate({ workUomId: workUom.id, unitsPerWorkUnit: value, materialUnit: unit.trim() });
  }
  function close() {
    if (changed && !stale) setConfirmDiscard(true);
    else onClose();
  }

  return <Dialog title={`Consumption for ${item.description || "material item"}`} eyebrow="Material Configuration" busy={mutation.isPending} onClose={close}>
    <div className="ui-dialog__body knowledge-material-specifications">
      {workUom ? <p>Work unit: {workUom.label}</p> : <p>The work unit is unavailable.</p>}
      <Field id={`${id}-quantity`} label={workUom ? `Material quantity per ${workUom.label}` : "Material quantity per work unit"}
        required>{props => <Input {...props} inputMode="decimal" maxLength={64} value={quantity}
          disabled={blocked || confirmRemove || confirmDiscard} onChange={event => { setQuantity(event.target.value); setValidationError(null); }} />}</Field>
      <Field id={`${id}-unit`} label="Material unit" required
        hint={item.packQuantity ? "Uses the item's saved pack unit." : undefined}>{props => <Input {...props} maxLength={200} value={unit}
          readOnly={Boolean(item.packQuantity)} disabled={blocked || confirmRemove || confirmDiscard} onChange={event => { setUnit(event.target.value); setValidationError(null); }} />}</Field>
      {stale ? <InlineMessage tone="warning" role="alert">This Main Line changed.
        <Button variant="quiet" onClick={() => {
          void client.invalidateQueries({ queryKey: procurementMaterialKeys.item(mainLine.mainLineId) });
          onClose();
        }}>Discard and refresh settings</Button>
      </InlineMessage> :
        (validationError || mutation.error) && <InlineMessage tone="error" role="alert">{validationError ?? mutation.error?.message}</InlineMessage>}
      {confirmDiscard && <InlineMessage tone="warning" role="alert">Discard unsaved consumption changes?
        <div className="knowledge-material-actions"><Button variant="quiet" onClick={() => setConfirmDiscard(false)}>Keep editing</Button>
          <Button variant="secondary" onClick={onClose}>Discard changes</Button></div>
      </InlineMessage>}
      {confirmRemove && <InlineMessage tone="warning" role="alert">Remove this saved consumption rule?
        <div className="knowledge-material-actions"><Button variant="quiet" disabled={mutation.isPending} onClick={() => setConfirmRemove(false)}>Cancel removal</Button>
          <Button variant="destructive-outline" disabled={blocked} onClick={() => mutation.mutate(null)}>Remove rule</Button></div>
      </InlineMessage>}
    </div>
    <div className="ui-dialog__actions">
      <Button variant="quiet" disabled={mutation.isPending} onClick={close}>Close</Button>
      {item.consumption && <Button variant="destructive-outline" disabled={blocked || confirmRemove || confirmDiscard} onClick={() => setConfirmRemove(true)}>Remove consumption</Button>}
      <Button disabled={blocked || !workUom || !changed || confirmRemove || confirmDiscard} busy={mutation.isPending} onClick={save}>Save consumption</Button>
    </div>
  </Dialog>;
}
