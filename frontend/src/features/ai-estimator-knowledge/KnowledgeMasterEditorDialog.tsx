import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useMemo, useState, type FormEvent } from "react";

import { Button } from "../../components/ui/Button";
import { ContextPanel } from "../../components/ui/ContextPanel";
import { Checkbox, Field, Input, Select, Textarea } from "../../components/ui/Field";
import { InlineMessage } from "../../components/ui/InlineMessage";
import {
  createKnowledgeMaster,
  updateKnowledgeMaster,
  type KnowledgeCreateMasterInput,
  type KnowledgeTaxVersionInput
} from "./knowledgeApi";
import { syncKnowledgeMasterMutation } from "./knowledgeMutationSync";
import type { MaterialUnitPurpose } from "../../../../shared/knowledge/materialDetails";
import type { KnowledgeMaster, KnowledgeMasterType } from "./knowledgeTypes";

interface KnowledgeMasterEditorDialogProps {
  readonly masterType: KnowledgeMasterType;
  readonly existing?: KnowledgeMaster;
  readonly quickAdd?: boolean;
  readonly usage?: "configuration" | "procurement";
  readonly onClose: () => void;
  readonly onSaved?: (master: KnowledgeMaster) => void;
  readonly create?: (input: KnowledgeCreateMasterInput) => Promise<KnowledgeMaster>;
}

const MASTER_SINGULAR_LABELS = {
  uoms: "UOM",
  vendors: "Vendor",
  taxes: "Tax",
  priorities: "Priority",
  surfaces: "Surface",
  modes: "Mode"
} as const satisfies Readonly<Record<KnowledgeMasterType, string>>;

export function KnowledgeMasterEditorDialog({
  masterType,
  existing,
  quickAdd = false,
  usage = "configuration",
  onClose,
  onSaved,
  create
}: KnowledgeMasterEditorDialogProps) {
  const formId = useId();
  const queryClient = useQueryClient();
  const [code, setCode] = useState(existing?.code ?? "");
  const [name, setName] = useState(existing?.name ?? "");
  const [description, setDescription] = useState(existing?.description ?? "");
  const [displayOrder, setDisplayOrder] = useState(String(existing?.displayOrder ?? ""));
  const [status, setStatus] = useState<"active" | "inactive">(
    existing?.status === "inactive" ? "inactive" : "active"
  );
  const [decimalScale, setDecimalScale] = useState(String(existing?.decimalScale ?? 0));
  const [purposes, setPurposes] = useState<readonly MaterialUnitPurpose[]>(existing?.purposes ?? []);
  const [dimension, setDimension] = useState(existing?.dimension ?? "");
  const [baseFactor, setBaseFactor] = useState(existing?.baseFactor ?? "");
  const [includeTaxVersion, setIncludeTaxVersion] = useState(!existing && masterType === "taxes");
  const [taxRateBps, setTaxRateBps] = useState("");
  const [taxTreatment, setTaxTreatment] = useState<"exclusive" | "inclusive">("exclusive");
  const [taxApplicability, setTaxApplicability] = useState("");
  const [effectiveFrom, setEffectiveFrom] = useState("");
  const [effectiveTo, setEffectiveTo] = useState("");
  const [taxStatus, setTaxStatus] = useState<"draft" | "active" | "inactive">(
    quickAdd && !existing && masterType === "taxes" ? "active" : "draft"
  );

  const taxVersion = useMemo<KnowledgeTaxVersionInput | undefined>(() => {
    if (masterType !== "taxes" || !includeTaxVersion) return undefined;
    const from = toIso(effectiveFrom);
    const to = effectiveTo ? toIso(effectiveTo) : null;
    const rateBps = Number(taxRateBps);
    if (!from || (effectiveTo && !to) || !Number.isInteger(rateBps)) return undefined;
    return {
      rateBps,
      treatment: taxTreatment,
      applicability: taxApplicability.trim(),
      effectiveFrom: from,
      effectiveTo: to,
      status: taxStatus
    };
  }, [effectiveFrom, effectiveTo, includeTaxVersion, masterType, taxApplicability, taxRateBps, taxStatus, taxTreatment]);

  const formValid = Boolean(
    (masterType === "uoms" || code.trim()) &&
      name.trim() &&
      (!existing || (
        displayOrder.trim() !== "" &&
        Number.isSafeInteger(Number(displayOrder)) &&
        Number(displayOrder) >= 0
      )) &&
      (masterType !== "uoms" || ([0, 1, 2, 3].includes(Number(decimalScale)) &&
        (!existing?.purposes?.length || purposes.length > 0) &&
        (!baseFactor.trim() || (Boolean(dimension.trim()) && /^\d+(?:\.\d+)?$/u.test(baseFactor.trim()) && Number(baseFactor) > 0)))) &&
      (masterType !== "taxes" || !includeTaxVersion || (taxVersion && taxApplicability.trim()))
  );

  const mutation = useMutation({
    mutationFn: async () => {
      const common: KnowledgeCreateMasterInput = {
        ...(code.trim() && (masterType !== "uoms" || code.trim() !== existing?.code) ? { code: code.trim() } : {}),
        name: name.trim(),
        description: description.trim() || null,
        ...(masterType === "uoms" ? {
          decimalScale: Number(decimalScale),
          ...(purposes.length || existing?.purposes ? { purposes } : {}),
          ...(dimension.trim() ? { dimension: dimension.trim() } : {}),
          ...(baseFactor.trim() ? { baseFactor: baseFactor.trim() } : {})
        } : {}),
        ...(taxVersion ? { taxVersion } : {})
      };
      if (!existing) return create ? create(common) : createKnowledgeMaster(masterType, common);
      return updateKnowledgeMaster(masterType, existing.id, {
        ...common,
        displayOrder: Number(displayOrder),
        expectedVersion: existing.version,
        status
      });
    },
    onSuccess: async (master) => {
      await syncKnowledgeMasterMutation(queryClient, masterType);
      onSaved?.(master);
      onClose();
    }
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (formValid) mutation.mutate();
  }

  const dirty = code !== (existing?.code ?? "")
    || JSON.stringify(purposes) !== JSON.stringify(existing?.purposes ?? [])
    || dimension !== (existing?.dimension ?? "") || baseFactor !== (existing?.baseFactor ?? "")
    || name !== (existing?.name ?? "")
    || description !== (existing?.description ?? "")
    || displayOrder !== String(existing?.displayOrder ?? "")
    || status !== (existing?.status === "inactive" ? "inactive" : "active")
    || decimalScale !== String(existing?.decimalScale ?? 0)
    || includeTaxVersion !== (!existing && masterType === "taxes")
    || taxRateBps !== ""
    || taxTreatment !== "exclusive"
    || taxApplicability !== ""
    || effectiveFrom !== ""
    || effectiveTo !== ""
    || taxStatus !== (quickAdd && !existing && masterType === "taxes" ? "active" : "draft");
  const itemLabel = MASTER_SINGULAR_LABELS[masterType];
  return (
    <ContextPanel
      title={`${existing ? "Edit" : quickAdd ? "Quick add" : "Add"} ${itemLabel}`}
      eyebrow={usage === "procurement" ? "Vendor directory" : "Estimation configuration"}
      description={
        usage === "procurement" ? "Saved vendors are shared across projects. Inactive vendors cannot be selected for new procurement items." : quickAdd
          ? "The value will become available in this item workspace after it is saved."
          : "Reusable values are shared by the additive AI estimator knowledge base."
      }
      onClose={onClose}
      busy={mutation.isPending}
      width="wide"
      className="knowledge-context-panel"
      dirty={dirty}
      footer={({ requestClose }) => (
        <div className="knowledge-dialog-actions">
          <Button type="button" variant="destructive-outline" onClick={requestClose} disabled={mutation.isPending}>Cancel</Button>
          <Button type="submit" form={formId} busy={mutation.isPending} disabled={!formValid}>{existing ? "Save changes" : `Add ${itemLabel}`}</Button>
        </div>
      )}>
      <form id={formId} className="knowledge-dialog-form knowledge-dialog-form--wide" onSubmit={submit}>
        <div className="knowledge-dialog-body">
          {mutation.error ? (
            <InlineMessage tone="error" role="alert">{mutation.error.message}</InlineMessage>
          ) : null}
          <div className="knowledge-form-grid">
            {masterType !== "uoms" ? <Field id="master-code" label="Code" required>
              {(props) => <Input {...props} value={code} maxLength={64} onChange={(event) => setCode(event.target.value)} />}
            </Field> : null}
            <Field id="master-name" label="Name" required>
              {(props) => <Input {...props} value={name} maxLength={240} onChange={(event) => setName(event.target.value)} />}
            </Field>
            {existing ? (
              <Field id="master-order" label="Display order" required>
                {(props) => <Input {...props} type="number" min={0} step={1} value={displayOrder} onChange={(event) => setDisplayOrder(event.target.value)} />}
              </Field>
            ) : null}
            {existing ? (
              <Field id="master-status" label="Status">
                {(props) => <Select {...props} value={status} onChange={(event) => setStatus(event.target.value as "active" | "inactive")}><option value="active">Active</option><option value="inactive">Inactive</option></Select>}
              </Field>
            ) : null}
            {masterType === "uoms" ? <>
              <Field id="master-symbol" label="Unit symbol" hint="Defaults to the generated code when omitted.">
                {props => <Input {...props} value={code} maxLength={64} onChange={event => setCode(event.target.value)} />}
              </Field>
              <Field id="master-decimal-scale" label="Quantity decimal places" required>
                {(props) => <Select {...props} value={decimalScale} onChange={(event) => setDecimalScale(event.target.value)}>{[0, 1, 2, 3].map((value) => <option key={value} value={value}>{value}</option>)}</Select>}
              </Field>
              <Field id="master-dimension" label="Unit category" hint="Use the same category for compatible units.">
                {props => <Input {...props} value={dimension} maxLength={100} onChange={event => setDimension(event.target.value)} />}
              </Field>
              <Field id="master-base-factor" label="Conversion factor to base unit">
                {props => <Input {...props} value={baseFactor} inputMode="decimal" onChange={event => setBaseFactor(event.target.value)} />}
              </Field>
              <fieldset className="knowledge-fieldset">
                <legend>Applies to</legend>
                {(["work", "material", "pack"] as const).map(purpose => <label key={purpose} className="knowledge-checkbox-row">
                  <Checkbox checked={purposes.includes(purpose)} onChange={event =>
                    setPurposes(event.target.checked ? [...purposes, purpose] : purposes.filter(value => value !== purpose))} />
                  {purpose === "work" ? "Work" : purpose === "material" ? "Material" : "Pack"}
                </label>)}
              </fieldset>
            </> : null}
          </div>
          <Field id="master-description" label="Description">
            {(props) => <Textarea {...props} value={description} maxLength={4000} onChange={(event) => setDescription(event.target.value)} />}
          </Field>

          {masterType === "taxes" ? (
            <fieldset className="knowledge-fieldset">
              <legend>Tax version</legend>
              {existing ? (
                <label className="knowledge-checkbox-row">
                  <Checkbox checked={includeTaxVersion} onChange={(event) => setIncludeTaxVersion(event.target.checked)} />
                  Append a new tax version
                </label>
              ) : null}
              {includeTaxVersion ? (
                <div className="knowledge-form-grid">
                  <Field id="tax-rate" label="Rate (basis points)" hint="For example, 1800 is 18%." required>
                    {(props) => <Input {...props} type="number" min={0} max={100000} step={1} value={taxRateBps} onChange={(event) => setTaxRateBps(event.target.value)} />}
                  </Field>
                  <Field id="tax-treatment" label="Treatment" required>
                    {(props) => <Select {...props} value={taxTreatment} onChange={(event) => setTaxTreatment(event.target.value as "exclusive" | "inclusive")}><option value="exclusive">Exclusive</option><option value="inclusive">Inclusive</option></Select>}
                  </Field>
                  <Field id="tax-applicability" label="Applicability" required>
                    {(props) => <Input {...props} value={taxApplicability} onChange={(event) => setTaxApplicability(event.target.value)} />}
                  </Field>
                  {!quickAdd ? (
                    <Field id="tax-version-status" label="Version status" required>
                      {(props) => <Select {...props} value={taxStatus} onChange={(event) => setTaxStatus(event.target.value as typeof taxStatus)}><option value="draft">Draft</option><option value="active">Active</option><option value="inactive">Inactive</option></Select>}
                    </Field>
                  ) : null}
                  <Field id="tax-effective-from" label="Effective from" required>
                    {(props) => <Input {...props} type="datetime-local" value={effectiveFrom} onChange={(event) => setEffectiveFrom(event.target.value)} />}
                  </Field>
                  <Field id="tax-effective-to" label="Effective to">
                    {(props) => <Input {...props} type="datetime-local" value={effectiveTo} onChange={(event) => setEffectiveTo(event.target.value)} />}
                  </Field>
                </div>
              ) : (
                <p className="knowledge-help-text">Existing tax-version details remain unchanged.</p>
              )}
            </fieldset>
          ) : null}
        </div>
      </form>
    </ContextPanel>
  );
}

function toIso(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}
