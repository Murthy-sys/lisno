import { useEffect, useId, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "../../components/ui/Button";
import { createKnowledgeMaterialOption } from "./knowledgeApi";
import { knowledgeQueryKeys } from "./knowledgeQueryKeys";
import type { KnowledgeMaterialOption } from "./knowledgeTypes";

interface Props {
  options: readonly KnowledgeMaterialOption[];
  selected: readonly string[];
  disabled: boolean;
  canCreate: boolean;
  createOption?: typeof createKnowledgeMaterialOption;
  onChange: (ids: string[]) => void;
  onCreating: (creating: boolean) => void;
}

export function KnowledgeMaterialBrandPicker({ options, selected, disabled, canCreate, createOption = createKnowledgeMaterialOption, onChange, onCreating }: Props) {
  const client = useQueryClient();
  const id = useId();
  const details = useRef<HTMLDetailsElement>(null);
  const mounted = useRef(false);
  const [search, setSearch] = useState("");
  const [name, setName] = useState<string | null>(null);
  const [created, setCreated] = useState<KnowledgeMaterialOption[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const available = [...options, ...created.filter(row => !options.some(saved => saved.id === row.id))];
  const matching = available.filter(option => !search.trim() || option.name.toLowerCase().includes(search.trim().toLowerCase()));
  const names = selected.map(id => available.find(row => row.id === id)?.name ?? "Unavailable brand");
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  function dismiss() {
    if (details.current) details.current.open = false;
    details.current?.querySelector("summary")?.focus();
  }
  async function add() {
    if (!name?.trim() || saving || disabled) return;
    setSaving(true); onCreating(true); setError("");
    try {
      const normalize = (text: string) => text.normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase();
      const option = available.find(row => normalize(row.name) === normalize(name))
        ?? await createOption({ kind: "brand", name: name.trim() });
      void client.invalidateQueries({ queryKey: knowledgeQueryKeys.materialOptions() });
      if (mounted.current) {
        setCreated(previous => [...previous.filter(row => row.id !== option.id), option]);
        if (!selected.includes(option.id)) onChange([...selected, option.id]);
        setName(null);
      }
    } catch (cause) {
      if (mounted.current) setError(cause instanceof Error ? cause.message : "Brand could not be created.");
    } finally {
      if (mounted.current) { setSaving(false); onCreating(false); }
    }
  }
  return <div className="knowledge-material-option">
    <span id={id} className="ui-field__label">Brands</span>
    <details ref={details} className="material-brand-picker" onBlur={event => {
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget as Node)) event.currentTarget.open = false;
    }} onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); dismiss(); } }}>
      <summary aria-label="Brands" aria-disabled={disabled} onClick={event => { if (disabled) event.preventDefault(); }}>
        {names.length ? names.join(", ") : "Select brands"}
      </summary>
      <div className="material-brand-menu" role="group" aria-labelledby={id}>
        <label htmlFor={`${id}-search`}>Search brands</label>
        <input id={`${id}-search`} type="search" value={search} disabled={disabled || saving}
          onChange={event => setSearch(event.target.value)} />
        {!matching.length && <p role="status">No matching brands.</p>}
        {matching.map(option => <label key={option.id}><input type="checkbox" checked={selected.includes(option.id)} disabled={disabled || saving}
          onChange={event => onChange(event.target.checked ? [...selected, option.id] : selected.filter(id => id !== option.id))} />{option.name}</label>)}
        {selected.filter(id => !available.some(row => row.id === id)).map(id => <label key={id}><input type="checkbox" checked disabled={disabled || saving}
          onChange={() => onChange(selected.filter(current => current !== id))} />Unavailable brand</label>)}
        {canCreate && (name === null
          ? <Button variant="quiet" size="compact" disabled={disabled} onClick={() => setName("")}>Add brand</Button>
          : <div className="knowledge-material-add"><label>New brand<input autoFocus maxLength={200} value={name} disabled={saving || disabled} onChange={event => setName(event.target.value)} /></label>
            {error && <p role="alert">{error}</p>}
            <Button size="compact" busy={saving} disabled={!name.trim() || disabled} onClick={() => void add()}>Save brand</Button>
            <Button variant="quiet" size="compact" disabled={saving} onClick={() => { setName(null); setError(""); }}>Cancel</Button>
          </div>)}
      </div>
    </details>
  </div>;
}
