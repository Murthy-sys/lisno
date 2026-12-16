import { useEffect, useRef, useState, type KeyboardEvent, type Ref } from "react";
import {
  LEAD_ROOMS,
  LEAD_ROOM_LABELS,
  type LeadRoom
} from "../../../../shared/projects/projectInitiation";
import type { FieldControlProps } from "../../components/ui/Field";
import "./project-language-multiselect.css";

/** Rooms in scope: the same disclosure listbox as "Languages Known", over the room keys. */
export function LeadRoomMultiSelect({
  id, value, onChange, disabled, inputRef, ...field
}: FieldControlProps & {
  value: readonly LeadRoom[];
  onChange: (value: LeadRoom[]) => void;
  disabled?: boolean;
  inputRef?: Ref<HTMLButtonElement>;
}) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const options = useRef<Array<HTMLButtonElement | null>>([]);
  const listId = `${id}-options`;
  const selectionId = `${id}-selection`;
  // Selection is kept in list order so the same rooms always produce the same payload.
  const selected = LEAD_ROOMS.filter((room) => value.includes(room));

  function close(restoreFocus = false) {
    setOpen(false);
    if (restoreFocus) trigger.current?.focus();
  }

  useEffect(() => { if (disabled) setOpen(false); }, [disabled]);
  useEffect(() => { if (open) options.current[activeIndex]?.focus(); }, [open, activeIndex]);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = LEAD_ROOMS.length - 1;
    const next = event.key === "ArrowDown" ? Math.min(index + 1, last)
      : event.key === "ArrowUp" ? Math.max(index - 1, 0)
      : event.key === "Home" ? 0 : event.key === "End" ? last : null;
    if (next !== null) {
      event.preventDefault();
      setActiveIndex(next);
    }
  }

  return <div ref={root} className="project-language-select"
    onBlur={(event) => {
      if (open && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget as Node)) close();
    }}
    onKeyDown={(event) => {
      if (open && event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        close(true);
      }
    }}>
    <button id={id} type="button" className="ui-control ui-select project-language-select__trigger"
      ref={(node) => { trigger.current = node; if (typeof inputRef === "function") inputRef(node); else if (inputRef) inputRef.current = node; }}
      aria-invalid={field["aria-invalid"]}
      aria-describedby={[field["aria-describedby"], selectionId].filter(Boolean).join(" ")}
      aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? listId : undefined}
      disabled={disabled}
      onClick={() => {
        if (open) close();
        else {
          setActiveIndex(Math.max(0, LEAD_ROOMS.findIndex((room) => value.includes(room))));
          setOpen(true);
        }
      }}>
      {selected.length ? selected.map((room) => LEAD_ROOM_LABELS[room]).join(", ") : "Select rooms"}
    </button>
    <span id={selectionId} className="sr-only" aria-live="polite">{selected.length} {selected.length === 1 ? "room" : "rooms"} selected</span>
    {open ? <div className="project-language-select__menu">
      <div id={listId} role="listbox" aria-label="Rooms in scope" aria-multiselectable="true" className="project-language-select__options">
        {LEAD_ROOMS.map((room, index) => <button
          ref={(node) => { options.current[index] = node; }}
          key={room} type="button" role="option" aria-selected={value.includes(room)}
          tabIndex={index === activeIndex ? 0 : -1} disabled={disabled}
          onFocus={() => setActiveIndex(index)} onKeyDown={(event) => navigate(event, index)}
          onClick={() => onChange(LEAD_ROOMS.filter((item) => item === room ? !value.includes(room) : value.includes(item)))}>
          <span>{LEAD_ROOM_LABELS[room]}</span>
          {value.includes(room) ? <span className="project-language-select__selected" aria-hidden="true">Selected</span> : null}
        </button>)}
      </div>
      <div className="project-language-select__actions">
        <button type="button" disabled={disabled || !value.length} onClick={() => onChange([])}>Clear rooms</button>
        <button type="button" disabled={disabled} onClick={() => close(true)}>Done</button>
      </div>
    </div> : null}
  </div>;
}
