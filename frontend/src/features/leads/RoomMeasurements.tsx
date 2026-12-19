import { useId, useRef } from "react";
import { roomGeometry, type RoomMeasurements as Measurements, type RoomOpening } from "../../../../shared/estimation/roomMeasurements";
import "./roomMeasurements.css";

type Room = Measurements & { id: string; label: string; sqft?: number };
interface Props {
  rooms: readonly Room[];
  disabled: boolean;
  onChange: (roomId: string, patch: Partial<Measurements>) => void;
}

const formatter = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3 });
const area = (n: number | null) => n === null ? "Pending" : formatter.format(n) + " sq ft";

export function salesRoomAreaLabel(room: Pick<Room, "length" | "width" | "sqft">) {
  if (room.length == null || room.width == null) {
    return room.sqft && room.sqft > 0 ? "Default " + formatter.format(room.sqft) + " sqft" : "Area pending";
  }
  const area = roomGeometry(room).floor;
  return area === null ? "Area pending" : formatter.format(area) + " sqft";
}

export function RoomMeasurements({ rooms, disabled, onChange }: Props) {
  if (!rooms.length) return null;
  return <section aria-label="Room measurements" className="sales-room-measurements">
    <h3>Room measurements</h3>
    <p>Enter dimensions in feet. Floor and ceiling use length × width. Net walls use perimeter × height, less doors and windows.</p>
    {rooms.map((room, index) => {
      const title = rooms.some(other => other.id !== room.id && other.label === room.label)
        ? room.label + " " + rooms.slice(0, index + 1).filter(other => other.label === room.label).length : room.label;
      return <RoomEditor key={room.id} room={room} title={title} disabled={disabled} onChange={onChange} />;
    })}
  </section>;
}

function RoomEditor({ room, title, onChange, disabled }: Omit<Props, "rooms"> & { room: Room; title: string }) {
  const id = useId();
  const addButton = useRef<HTMLButtonElement>(null);
  const openings = room.openings ?? [];
  const result = roomGeometry(room);
  const gross = result.perimeter !== null && room.height && room.height > 0 ? result.perimeter * room.height : null;
  const update = (patch: Partial<Measurements>) => onChange(room.id, patch);
  const addOpening = (kind: RoomOpening["kind"]) => {
    const openingId = crypto.randomUUID();
    update({ openings: [...openings, { kind, id: openingId, count: 1, width: 0, height: 0 }] });
    requestAnimationFrame(() => document.getElementById(id + openingId)?.focus());
  };
  const numberField = (label: string, name: string, value: number | null | undefined,
    set: (n: number | null) => void, opening = false, count = false, inputId?: string) => {
    const invalid = value == null ? opening : value <= 0 || count && !Number.isSafeInteger(value);
    return <label>{label}<input id={inputId} type="number" aria-label={title + " " + name} inputMode={count ? "numeric" : "decimal"}
      min={count ? 1 : 0} step={count ? 1 : "any"} required={opening} aria-invalid={invalid || undefined}
      value={opening && value === 0 ? "" : value ?? ""}
      onChange={event => set(event.currentTarget.value === "" ? null : event.currentTarget.valueAsNumber)} />
      {invalid ? <small>{count ? "Enter a whole count above zero." : "Enter a measurement above zero."}</small> : null}
    </label>;
  };
  return <fieldset disabled={disabled} aria-describedby={result.error ? id : undefined}>
    <legend>{title}</legend>
    <div className="sales-room-measurements__inputs">
      {numberField("Length (ft)", "length (ft)", room.length, length => update({ length }))}
      {numberField("Width (ft)", "width (ft)", room.width, width => update({ width }))}
      {numberField("Height (ft)", "height (ft)", room.height, height => update({ height }))}
    </div>
    {openings.map((opening, index) => {
      const name = (opening.kind === "door" ? "Door " : "Window ") + openings.slice(0, index + 1).filter(other => other.kind === opening.kind).length;
      const edit = (field: "width" | "height" | "count", n: number | null) =>
        update({ openings: openings.map(item => item.id === opening.id ? { ...item, [field]: n ?? 0 } : item) });
      return <div key={opening.id} className="sales-room-measurements__inputs" role="group" aria-label={name}>
        <strong>{name}</strong>
        {numberField("Width (ft)", name + " width (ft)", opening.width, n => edit("width", n), true, false, id + opening.id)}
        {numberField("Height (ft)", name + " height (ft)", opening.height, n => edit("height", n), true)}
        {numberField("Count", name + " count", opening.count, n => edit("count", n), true, true)}
        <button type="button" aria-label={"Remove " + name + " in " + title} onClick={() => {
          update({ openings: openings.filter(item => item.id !== opening.id) });
          addButton.current?.focus();
        }}>Remove</button>
      </div>;
    })}
    <div className="sales-room-measurements__actions">
      <button type="button" ref={addButton} onClick={() => addOpening("door")}>Add door</button>
      <button type="button" onClick={() => addOpening("window")}>Add window</button>
    </div>
    {result.error ? <p id={id} role="alert">{result.error}</p> : null}
    {result.floor === null ? <p>Enter length and width to replace the default room area.</p> : null}
    <dl aria-live="polite">
      <div><dt>Floor and ceiling</dt><dd>{area(result.floor)}</dd></div>
      <div><dt>Perimeter</dt><dd>{result.perimeter === null ? "Pending" : formatter.format(result.perimeter) + " ft"}</dd></div>
      <div><dt>Gross walls</dt><dd>{area(gross)}</dd></div>
      <div><dt>Openings</dt><dd>{area(result.error ? null : result.deductions)}</dd></div>
      <div><dt>Net walls</dt><dd>{area(result.walls)}</dd></div>
    </dl>
  </fieldset>;
}
