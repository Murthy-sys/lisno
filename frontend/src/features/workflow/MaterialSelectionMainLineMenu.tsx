import { useEffect, useId, useRef, useState } from "react";
import type { MaterialSelectionCandidate } from "./materialSelectionsApi";

/** Local menu keeps candidate identity and room labels intact. */
export function MaterialSelectionMainLineMenu({ candidates, disabled, busy, label, onSelect }: {
  candidates: MaterialSelectionCandidate[]; disabled: boolean; busy: boolean; label: string; onSelect: (id: string) => void;
}) {
  const id = useId(); const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null); const trigger = useRef<HTMLButtonElement>(null);
  const options = useRef<Array<HTMLButtonElement | null>>([]);
  const initialFocus = useRef(0);
  useEffect(() => { if (disabled) setOpen(false); }, [disabled]);
  useEffect(() => {
    if (!open) return;
    options.current[initialFocus.current]?.focus();
    function outside(event: PointerEvent) { if (!root.current?.contains(event.target as Node)) setOpen(false); }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  function close() { setOpen(false); trigger.current?.focus(); }
  return <div ref={root} className="relative material-selection-add-control" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
    <button ref={trigger} type="button" className="flex min-h-11 w-full items-center justify-between gap-3 border border-[var(--color-border-strong)] bg-[var(--button-primary-ink)] px-3 py-2 text-sm text-[var(--button-secondary-ink)] disabled:cursor-not-allowed disabled:opacity-50"
      aria-label="Add Main Line" aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined} aria-busy={busy || undefined} disabled={disabled}
      onClick={() => { initialFocus.current = 0; setOpen(value => !value); }} onKeyDown={event => {
        if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); initialFocus.current = event.key === "ArrowUp" ? candidates.length - 1 : 0; setOpen(true); }
        if (event.key === "Escape") close();
      }}><span className="material-selection-add-label"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="m12 3 9 5-9 5-9-5 9-5ZM3 12l9 5 9-5M3 16l9 5 9-5" /></svg>{label}</span><span aria-hidden="true">▾</span></button>
    {open && !disabled ? <div id={id} role="menu" aria-label="Add Main Line" className="absolute right-0 z-20 mt-1 max-h-72 w-max min-w-full max-w-[min(26rem,calc(100vw-4rem))] overflow-y-auto border border-[var(--color-border-strong)] bg-[var(--button-primary-ink)] p-1" onKeyDown={event => {
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close(); return; }
      const current = options.current.findIndex(option => option === document.activeElement);
      const next = event.key === "ArrowDown" ? (current + 1) % candidates.length : event.key === "ArrowUp" ? (current - 1 + candidates.length) % candidates.length : event.key === "Home" ? 0 : event.key === "End" ? candidates.length - 1 : null;
      if (next !== null) { event.preventDefault(); options.current[next]?.focus(); }
    }}>
      {candidates.map((candidate, index) => <button key={candidate.selectionId} ref={element => { options.current[index] = element; }} type="button" role="menuitem" tabIndex={-1}
        className="block min-h-11 w-full whitespace-normal px-3 py-2 text-left text-sm text-[var(--button-secondary-ink)] focus:bg-[var(--color-surface-subtle)]"
        onClick={() => { close(); onSelect(candidate.selectionId); }}>{candidate.lineName}{candidate.roomName ? ` · ${candidate.roomName}` : ""}</button>)}
    </div> : null}
  </div>;
}
