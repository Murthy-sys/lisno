import { useEffect, useRef, useState } from "react";
import type { LeadFloorPlanSummary } from "../../../../shared/projects/projectInitiation";
import { roomGeometry, type RoomMeasurements } from "../../../../shared/estimation/roomMeasurements";
import { Button } from "../../components/ui/Button";
import { Dialog } from "../../components/ui/Dialog";
import type { EstimateRoomDefinition } from "./estimateRoomOptions";
import { coveredPlanWork, planItemChoices, surfaceLabels, type PlanCatalogue } from "./floorPlanItems";
import { isGenericPlanBathroom, planBathroomTargets } from "./planBathroomTargets";
import { unmatchedPlanWork } from "./planWorkSuggestions";
import { furnitureLabels, type FurnitureCount } from "./planFurniture";
import type { PlanDimension } from "./floorPlanDimensions";
import { downloadLeadFloorPlan } from "./leadFloorPlanApi";
import "./floorPlanMeasurementReview.css";

type Room = RoomMeasurements & { id: string; typeId: string; label: string };
type Target = { room?: Room; typeId: string; label: string; value: string };
export type PlanRoomChange = { id?: string; typeId: string; length: number; width: number; height?: number | null; itemIds?: string[]; furniture?: FurnitureCount[] };
export interface PlanEditor {
  rooms: readonly Room[];
  definitions: readonly EstimateRoomDefinition[];
  items?: PlanCatalogue;
  loadingItems?: boolean;
  itemsUnavailable?: boolean;
  openBuilder?: boolean;
  onApply: (measurements: PlanRoomChange[]) => boolean | void;
}
export interface PlanSource {
  plan: LeadFloorPlanSummary;
  file?: File;
  reviewOnly?: boolean;
}

interface Props extends PlanEditor {
  leadId: string;
  source: PlanSource;
  disabled: boolean;
  onClose: () => void;
}

const normalName = (name: string) => name.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "");
const aliases: Record<string, string> = {
  livingroom: "living", living: "living", livingdining: "living", hall: "living",
  masterbedroom: "master", masterbed: "master", mbedroom: "master", masterbathroom: "bath_m",
  diningroom: "dining", diningarea: "dining", kitchenutility: "utility", utilityarea: "utility",
  balcony: "balcony", utility: "utility", foyer: "foyer", entrance: "foyer", study: "study",
  homeoffice: "study", commonbath: "bath_c", commontoilet: "bath_c"
};

function matchRoom(label: string, choices: Target[]) {
  const name = normalName(label);
  const exact = choices.filter(option => normalName(option.label) === name);
  if (exact.length) return exact.length === 1 ? exact[0].value : "";
  const bed = /^(?:bedroom|bed|br)0*(\d+)$/.exec(name);
  const type = bed ? Number(bed[1]) === 1 ? "master" : "bedroom" + Number(bed[1]) : aliases[name];
  const candidates = choices.filter(option => type ? option.typeId === type
    : /^(?:bedroom|bed|br)$/.test(name) && /^(master|bedroom\d+)$/.test(option.typeId));
  return candidates.length === 1 ? candidates[0].value : "";
}

export const separatePlanRooms: EstimateRoomDefinition[] = [
  { typeId: "dining", label: "Dining", group: "Common Areas", sqft: 0 },
  { typeId: "utility", label: "Utility", group: "Common Areas", sqft: 0 }
];

function targets({ rooms, definitions }: PlanEditor): Target[] {
  return [
    ...rooms.map(room => ({ room, typeId: room.typeId, label: room.label, value: "room-" + room.id })),
    ...[...definitions, ...separatePlanRooms].filter(def => !rooms.some(room => room.typeId === def.typeId))
      .map(def => ({ typeId: def.typeId, label: def.label, value: "add-" + def.typeId }))
  ];
}

function planTargets(editor: PlanEditor, dimensions: PlanDimension[]) {
  const bathrooms = planBathroomTargets(dimensions, editor.rooms);
  const choices = targets({ ...editor, definitions: [...editor.definitions, ...bathrooms.definitions] });
  return { choices, bathrooms };
}

function initialRows(dimensions: PlanDimension[], { choices, bathrooms }: ReturnType<typeof planTargets>) {
  const matches = dimensions.map((item, index) => isGenericPlanBathroom(item.label)
    ? bathrooms.matches.get(index) ?? "" : matchRoom(item.label, choices));
  // The master slot is called Bedroom 1 in Setup. If the drawing also calls
  // a different room Bedroom 1, keep the same mapping when reading it again.
  const master = dimensions.filter(item => aliases[normalName(item.label)] === "master");
  const numbered = dimensions.filter(item => /^(?:bedroom|bed|br)0*1$/.test(normalName(item.label)));
  if (master.length === 1 && numbered.length === 1) {
    const first = dimensions.indexOf(numbered[0]);
    const masterValue = matches[dimensions.indexOf(master[0])];
    const second = choices.filter(choice => choice.typeId === "bedroom2");
    if (masterValue && matches[first] === masterValue) {
      matches[first] = second.length === 1 && !matches.includes(second[0].value) ? second[0].value : "";
    }
  }
  return dimensions.map((item, index) => ({
    ...item, length: String(item.length), width: String(item.width), height: undefined as string | undefined, selections: {} as Record<string, string>,
    destination: matches.indexOf(matches[index]) === matches.lastIndexOf(matches[index]) ? matches[index] : ""
  }));
}

// Leave conflicts for manual review so replacing a plan cannot silently
// overwrite dimensions already entered by Sales.
function builderChanges(editor: PlanEditor, dimensions: PlanDimension[]): PlanRoomChange[] | undefined {
  if (!editor.items || editor.itemsUnavailable) return;
  const matches = planTargets(editor, dimensions);
  const changes: PlanRoomChange[] = [];
  for (const row of initialRows(dimensions, matches)) {
    const target = matches.choices.find(choice => choice.value === row.destination);
    if (!target) return;
    const { room, typeId, label } = target;
    const length = Number(row.length), width = Number(row.width);
    if ((room?.length != null && room.length !== length) || (room?.width != null && room.width !== width)) return;
    const measured = { ...room, id: room?.id ?? target.value, typeId, label, length, width };
    const geometry = roomGeometry(measured);
    if (geometry.error || geometry.floor == null) return;
    const itemIds = planItemChoices(editor.items, measured).flatMap(group => group.suggestedId ? [group.suggestedId] : []);
    changes.push({ id: room?.id, typeId, length, width, ...(row.furniture?.length ? { furniture: row.furniture } : {}), ...(itemIds.length ? { itemIds } : {}) });
  }
  return changes;
}

function ReviewRows({ dimensions, disabled, onClose, ...editor }: PlanEditor & {
  dimensions: PlanDimension[]; disabled: boolean; onClose: () => void;
}) {
  const matches = planTargets(editor, dimensions);
  const { choices } = matches;
  const [rows, setRows] = useState(() => initialRows(dimensions, matches));
  const update = (index: number, patch: Partial<(typeof rows)[number]>) =>
    setRows(current => current.map((row, i) => i === index ? { ...row, ...patch } : row));
  const [applyError, setApplyError] = useState(false);
  const changes: PlanRoomChange[] = [];
  const lighting: { index: number; id: string; selected: boolean }[] = [];
  let hasTemporary = false;
  const fields = rows.map((row, i) => {
    const target = choices.find(option => option.value === row.destination);
    const room = target?.room;
    const length = Number(row.length), width = Number(row.width);
    const height = row.height === undefined ? room?.height : row.height === "" ? null : Number(row.height);
    const geometry = roomGeometry({ ...room, length, width, height });
    const duplicate = target && rows.some((other, index) => i !== index && row.destination === other.destination);
    const problem = duplicate ? "Choose a different room or skip this measurement."
      : row.destination && !target ? "Choose a room again." : geometry.error;
    const sameName = rows.filter(item => item.label === row.label);
    const label = sameName.length > 1 ? row.label + " (" + (sameName.indexOf(row) + 1) + ")" : row.label;
    const measured = { ...room, id: room?.id ?? target?.value ?? "", typeId: target?.typeId,
      label: target?.label ?? label, length, width, height };
    const groups = target && !problem && editor.items
      ? planItemChoices(editor.items, measured, row.selections.ceiling === undefined ? undefined : [row.selections.ceiling])
      : [];
    const covered = coveredPlanWork(editor.items?.lines ?? [], measured.id);
    for (const group of groups) covered.add(group.work);
    const otherWork = !problem ? unmatchedPlanWork(measured, covered) : [];
    const itemIds: string[] = [];
    const itemFields = groups.map(({ work, basis, options, suggestedId }) => {
      const selectedId = row.selections[work] ?? suggestedId;
      const selected = options.find(line => line.mainLineId === selectedId);
      if (selected) itemIds.push(selected.mainLineId);
      const select = (value: string) => update(i, { selections: {
        // Clearing a ceiling must not silently replace it with a new paid package.
        ...(work === "ceiling" && !value ? { lighting: "", ceilingFinish: "" } : {}),
        ...row.selections, [work]: value
      } });
      const name = (line: typeof options[number]) => line.mainLineName + " · " +
        line.quantity.toLocaleString("en-IN", { maximumFractionDigits: 6 }) + " " + line.uomName;
      const first = options[0];
      const source = work === "lighting" ? "Full room area" : surfaceLabels[basis];
      const workLabel = work === "lighting" ? "Lighting" : work === "ceilingFinish" ? "Ceiling finish" : source;
      if (work === "lighting" && suggestedId) lighting.push({ index: i, id: suggestedId, selected: Boolean(selected) });
      if (options.some(option => option.itemType === "temporary")) hasTemporary = true;
      return options.length === 1 ? <label key={work} className="plan-review__item">
        <input type="checkbox" checked={Boolean(selected)} aria-label={"Add " + first.mainLineName + " in " + label}
          onChange={event => select(event.currentTarget.checked ? first.mainLineId : "")} />
        <span>{name(first)} · {source}{first.itemType === "temporary" && <small>Price approval required</small>}</span>
      </label> : <label key={work} className="plan-review__choice">{workLabel} item
        <select aria-label={label + " " + workLabel + " item"} value={selected?.mainLineId ?? ""}
          onChange={event => select(event.currentTarget.value)}>
          <option value="">No new item</option>
          {options.map(option => <option key={option.key} value={option.mainLineId}>{name(option)} · {option.mainBasketName}
            {option.itemType === "temporary" ? " · Price approval required" : ""}</option>)}
        </select>
      </label>;
    });
    if (target && !problem) changes.push({ id: room?.id, typeId: target.typeId, length, width,
      ...(row.furniture?.length ? { furniture: row.furniture } : {}),
      ...(row.height !== undefined && height !== room?.height ? { height } : {}), ...(itemIds.length ? { itemIds } : {}) });
    return <fieldset key={i} className="plan-review__room">
      <legend>{label}</legend>
      <p>Page {row.page} · {row.source}</p>
      <div className="plan-review__values">
        <label>Estimate room
          <select aria-label={label + " estimate room"} value={row.destination}
            onChange={event => update(i, { destination: event.currentTarget.value, height: undefined, selections: {} })}>
            <option value="">Skip this measurement</option>
            {choices.map(choice => <option key={choice.value} value={choice.value}>
              {choice.room ? choice.label : "Add " + choice.label}
            </option>)}
          </select>
        </label>
        {(["length", "width"] as const).map(field => <label key={field}>
          {field === "length" ? "Length (ft)" : "Width (ft)"}
          <input type="number" min="0" step="any" inputMode="decimal" value={row[field]}
            aria-label={label + " " + field + " (ft) from plan"}
            onChange={event => update(i, { [field]: event.currentTarget.value })} />
        </label>)}
        <label>Height (ft)
          <input type="number" min="0" step="any" inputMode="decimal" placeholder="Optional"
            value={row.height ?? room?.height ?? ""} aria-label={label + " height (ft) for wall quantities"}
            onChange={event => update(i, { height: event.currentTarget.value })} />
        </label>
      </div>
      {!row.destination ? <p>Skipped. Select a room above to use this measurement.</p>
        : problem ? <p role="alert">{problem}</p>
        : <p>{room?.length && room.width ? "Current " + room.length + " × " + room.width + " ft · " : ""}
          Floor area {geometry.floor?.toLocaleString("en-IN", { maximumFractionDigits: 3 })} sq ft</p>}
      {target && !problem && row.furniture?.length ? <p>
        {row.furniture.map(({ kind, quantity }) => furnitureLabels[kind] + " × " + quantity).join(" · ")}. Review quantities in Estimate Builder.
      </p> : null}
      {target && !problem && editor.items && itemFields}
      {room && editor.items?.lines.some(line => line.roomId === room.id && line.included) &&
        <p>Existing items kept. Linked quantities will update.</p>}
      {otherWork.length > 0 && <div className="plan-review__other">
        <p>Other measured work · excluded from price</p>
        <ul>{otherWork.map(item => <li key={item.basis}><span>{item.name}</span>
          <strong>{item.quantity.toLocaleString("en-IN", { maximumFractionDigits: 3 })} {item.unit}</strong></li>)}</ul>
      </div>}
    </fieldset>;
  });
  const selected = rows.filter(row => row.destination).length;
  const added = changes.reduce((total, change) => total + (change.itemIds?.length ?? 0), 0);
  const pieces = changes.flatMap(row => row.furniture ?? []).reduce((sum, row) => sum + row.quantity, 0);
  const unchanged = editor.rooms.filter(room => !changes.some(change => change.id === room.id));
  return <>
    <p>Check the rooms and clear work outside the scope. Add a height for wall quantities. Existing openings and manual quantities are kept.</p>
    {editor.loadingItems ? <p role="status">Checking available estimate items…</p>
      : editor.itemsUnavailable ? <p role="alert">Could not load estimate items. Apply sizes only or retry from Documents and brief.</p>
      : editor.items && <p>Checked items go to Estimate Builder. Use Other measured work there to request missing prices.</p>}
    {hasTemporary && <p>Temporary items need price approval. Select false ceiling painting only where there is a false ceiling.</p>}
    {lighting.length > 1 && <label className="plan-review__item plan-review__lighting">
      <input type="checkbox" checked={lighting.every(item => item.selected)}
        ref={input => { if (input) input.indeterminate = lighting.some(item => item.selected) && !lighting.every(item => item.selected); }}
        onChange={event => {
          const include = event.currentTarget.checked;
          setRows(current => current.map((row, index) => {
            const light = lighting.find(item => item.index === index);
            return light ? { ...row, selections: { ...row.selections, lighting: include ? light.id : "" } } : row;
          }));
        }} />
      Include full-room lighting in {lighting.length} rooms
    </label>}
    {unchanged.length > 0 && <p role="status">Rooms left unchanged · {unchanged.map(room => room.label).join(", ")}</p>}
    {fields}
    {applyError && <p role="alert">The estimate changed. Check the rooms and items, then apply again.</p>}
    <div className="plan-review__actions">
      <span role="status">{changes.length} of {rows.length} rooms · {pieces ? `${pieces} detected ${pieces === 1 ? "piece" : "pieces"} · ` : ""}{added} new {added === 1 ? "item" : "items"}</span>
      <Button variant="secondary" onClick={onClose}>Cancel</Button>
      <Button disabled={disabled || editor.loadingItems || !selected || selected !== changes.length} onClick={() => { if (editor.onApply(changes) === false) setApplyError(true); }}>
        {added || pieces ? "Apply measurements and items" : "Apply measurements"}
      </Button>
    </div>
  </>;
}

export function FloorPlanMeasurementReview({ leadId, source, disabled, onClose, ...editor }: Props) {
  const [progress, setProgress] = useState("Reading floor plan…");
  const [result, setResult] = useState<{ dimensions: PlanDimension[]; warning?: string }>();
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function read() {
      const { readMeasuredPlan } = await import("./readMeasuredPlan");
      if (signal.aborted) return;
      const file = source.file ?? new File([(await downloadLeadFloorPlan(leadId, signal)).blob],
        source.plan.fileName, { type: source.plan.mimeType });
      if (signal.aborted) return;
      const data = await readMeasuredPlan(file, signal, message => { if (!signal.aborted) setProgress(message); });
      if (!signal.aborted) setResult(data);
    }
    void read().catch(() => {
      if (!signal.aborted) setResult({ dimensions: [], warning: "Could not read this plan. Check the file or enter the room measurements manually." });
    });
    return () => controller.abort();
  }, [source, leadId]);
  // A just-uploaded attachment can still be refreshing the lead. Defer
  // eligibility until that request settles, but never switch out of a review.
  const [review, setReview] = useState(() => Boolean(source.reviewOnly) || (!editor.openBuilder && !editor.loadingItems));
  const attempted = useRef(false);
  const preparing = !review && !result?.warning && (!result || result.dimensions.length > 0);
  useEffect(() => {
    if (!preparing || !result || attempted.current || editor.loadingItems) return;
    attempted.current = true;
    const changes = !disabled && editor.openBuilder && builderChanges(editor, result.dimensions);
    if (!changes || editor.onApply(changes) === false) setReview(true);
  }, [preparing, result, disabled, editor]);

  return <Dialog title={preparing ? "Reading floor plan" : "Review floor plan measurements"} eyebrow="Estimate Builder" description={source.plan.fileName}
    className="plan-review" onClose={onClose}>
    <div className="plan-review__content">
      {result?.warning && <p role="status">{result.warning}</p>}
      {!result || preparing ? <>
        <p role="status">{result ? "Matching items to rooms…" : progress}</p>
        <Button variant="secondary" onClick={onClose}>Cancel reading</Button>
      </> : result.dimensions.length ? <ReviewRows dimensions={result.dimensions} disabled={disabled} onClose={onClose} {...editor} />
        : <>
          <p>No room dimensions were applied. Use a plan with labelled rooms and units, or enter them in the estimate.</p>
          <Button disabled={disabled} onClick={() => editor.onApply([])}>Enter measurements manually</Button>
        </>}
    </div>
  </Dialog>;
}
