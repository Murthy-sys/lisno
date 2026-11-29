import type { ReactNode } from "react";
import type { AssignmentPagination, DesignerSuggestion } from "../../../../shared/projects/designerAssignment";
import { PROJECT_LANGUAGE_OPTIONS } from "../../../../shared/projects/projectInitiation";
import { Button } from "../../components/ui/Button";
import { Field, Input } from "../../components/ui/Field";
import "./designerHandoff.css";

export const designerLanguageLabel = (value: string | null) => PROJECT_LANGUAGE_OPTIONS.find(option => option.value === value)?.label ?? "Not provided";
const languageMatches = { preferred: "Preferred language matches project", known: "Speaks the project’s preferred language", none: "No language match", unknown: "Language match unavailable" };
const locationMatches = { same_location: "Same area/location", city_text: "City text match", none: "No location match", unknown: "Location match unavailable" };

export function DesignerSuggestionSearch({ id, value, onChange, onSearch, disabled = false, inputDisabled = false }: {
  id: string; value: string; onChange: (value: string) => void; onSearch: () => void; disabled?: boolean; inputDisabled?: boolean;
}) {
  return <form className="designer-suggestions__search" onSubmit={event => { event.preventDefault(); onSearch(); }}>
    <Field id={id} label="Search Designers by name">{props => <Input {...props} value={value} disabled={inputDisabled} onChange={event => onChange(event.target.value)} />}</Field>
    <Button variant="secondary" type="submit" disabled={disabled}>Search</Button>
  </form>;
}

/** Shared presentation only. Each assignment workflow owns its permissions and commands. */
export function DesignerSuggestionList({ items, renderActions }: { items: DesignerSuggestion[]; renderActions: (designer: DesignerSuggestion) => ReactNode }) {
  return <ol className="designer-suggestions__list" aria-label="Designer suggestions">{items.map(designer => <li className="designer-suggestion" key={designer.id}>
    <h3>{designer.name}</h3>
    <dl><div><dt>Projects handling</dt><dd>{designer.activeProjectCount}</dd></div>
      <div><dt>Preferred language</dt><dd>{designerLanguageLabel(designer.preferredLanguage)}</dd></div>
      <div><dt>Known languages</dt><dd>{designer.languagesKnown.length ? designer.languagesKnown.map(designerLanguageLabel).join(", ") : "Not provided"}</dd></div>
      <div><dt>Location</dt><dd>{designer.location || "Not provided"}</dd></div></dl>
    <p className="designer-suggestion__match">{languageMatches[designer.languageMatch]} · {locationMatches[designer.locationMatch]}</p>
    {designer.blockedReason ? <p>{designer.blockedReason}</p> : null}
    <div className="designer-assignment-actions">{renderActions(designer)}</div>
  </li>)}</ol>;
}

export function DesignerSuggestionPagination({ pagination, offset, pageSize, disabled, onOffsetChange }: {
  pagination: AssignmentPagination; offset: number; pageSize: number; disabled: boolean; onOffsetChange: (offset: number) => void;
}) {
  return <nav className="designer-assignment-pagination" aria-label="Designer suggestions pages">
    <Button variant="secondary" disabled={offset === 0 || disabled} onClick={() => onOffsetChange(Math.max(0, offset - pageSize))}>Previous Designers</Button>
    <span>{pagination.total} active Designers</span>
    <Button variant="secondary" disabled={!pagination.hasMore || disabled} onClick={() => onOffsetChange(offset + pageSize)}>Next Designers</Button>
  </nav>;
}
