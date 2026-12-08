import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "../../components/ui/Button";
import { Field, Input } from "../../components/ui/Field";
import { InlineMessage } from "../../components/ui/InlineMessage";
import { SearchCombobox } from "../../components/ui/SearchCombobox";
import { knowledgeQueryKeys } from "./knowledgeQueryKeys";
import { materialMasterApi, materialMasterKeys, type MaterialMasterKind, type MaterialMasterOption } from "./materialMasterApi";
import "./material-master-select.css";

const pageSize = 25;
const optionKey = (item: MaterialMasterOption) => item.id;

export function useMaterialMasterSelected(kind: MaterialMasterKind, id?: string, enabled = true) {
  return useQuery({
    queryKey: materialMasterKeys.selected(kind, id),
    queryFn: ({ signal }) => materialMasterApi.list({ kind, selectedId: id, limit: 1 }, signal),
    enabled: enabled && Boolean(id),
    staleTime: 30_000,
    select: page => page.selected?.id === id ? page.selected : undefined
  });
}

interface MaterialMasterSelectProps {
  readonly kind: MaterialMasterKind;
  readonly categoryId?: string;
  readonly value?: string;
  readonly onChange: (option: MaterialMasterOption | null) => void;
  readonly label?: string;
  readonly disabled?: boolean;
  readonly allowCreate?: boolean;
  readonly allowClear?: boolean;
  readonly includeInactive?: boolean;
}

export function MaterialMasterSelect({ kind, categoryId, value, onChange, label, disabled, allowCreate, allowClear = true, includeInactive = false }: MaterialMasterSelectProps) {
  const id = useId();
  const client = useQueryClient();
  const searchInput = useRef<HTMLInputElement>(null);
  const createInput = useRef<HTMLInputElement>(null);
  const focusAfterCreate = useRef(false);
  const [query, setQuery] = useState<{ scope: string; text: string } | null>(null);
  const [debounced, setDebounced] = useState<{ scope: string; text: string } | null>(null);
  const [creation, setCreation] = useState<{ scope: string; name: string } | null>(null);
  const type = kind === "material_type";
  const fieldLabel = label ?? (type ? "Material Type" : "Material Category");
  const canCreate = allowCreate && !includeInactive;
  const choiceLabel = type ? "material type" : "material category";
  const pluralLabel = type ? "material types" : "material categories";
  const scope = JSON.stringify([kind, categoryId, value]);
  const scopeRef = useRef(scope);
  scopeRef.current = scope;
  const adding = creation?.scope === scope;
  const unavailable = type && !categoryId;
  const interactive = !disabled && !unavailable;
  const selection = useMaterialMasterSelected(kind, value);
  const selected = selection.data ?? null;
  const optionLabel = (option: MaterialMasterOption) => includeInactive && !option.active ? `${option.name} (inactive)` : option.name;
  const inputQuery = query?.scope === scope ? query.text : null;
  const typed = inputQuery?.trim() ?? "";
  const settled = debounced?.scope === scope ? debounced.text : "";
  const searchPending = typed !== settled;

  useEffect(() => {
    if (!typed) {
      setDebounced(null);
      return;
    }
    const timer = setTimeout(() => setDebounced({ scope, text: typed }), 180);
    return () => clearTimeout(timer);
  }, [scope, typed]);
  useEffect(() => { if (adding) createInput.current?.focus(); }, [adding]);

  const choices = useInfiniteQuery({
    queryKey: materialMasterKeys.search(kind, type ? categoryId : undefined, searchPending ? undefined : settled, includeInactive),
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => materialMasterApi.list({
      kind, ...(type && categoryId ? { categoryId } : {}), q: settled || undefined, offset: pageParam, limit: pageSize, ...(includeInactive ? { includeInactive } : {})
    }, signal),
    getNextPageParam: (last, _pages, previous) => last.nextOffset !== null && last.nextOffset > previous ? last.nextOffset : undefined,
    enabled: interactive && !searchPending,
    staleTime: 30_000,
    retry: false
  });
  const items = [...new Map(choices.data?.pages.flatMap(page => page.items)
    .filter(option => (includeInactive || option.active) && (!type || option.categoryId === categoryId))
    .map(option => [option.id, option])).values()];
  const updateSelection = (option: MaterialMasterOption | null) => {
    if (option) client.setQueryData(materialMasterKeys.selected(kind, option.id), { items: [], nextOffset: null, selected: option });
    setQuery(null);
    onChange(option);
  };
  const mutation = useMutation({
    mutationFn: ({ name, ...input }: { name: string; categoryId?: string; scope: string }) =>
      materialMasterApi.create({ kind, name: name.trim(), ...(type ? { categoryId: input.categoryId } : {}) }),
    onSuccess: (option, input) => {
      if (scopeRef.current === input.scope) {
        updateSelection(option);
        focusAfterCreate.current = true;
        setCreation(null);
      }
      void Promise.all([
        client.invalidateQueries({ queryKey: materialMasterKeys.all }),
        client.invalidateQueries({ queryKey: knowledgeQueryKeys.materialOptions() })
      ]);
    }
  });
  useEffect(() => {
    if (mutation.isSuccess && focusAfterCreate.current) {
      focusAfterCreate.current = false;
      if (document.activeElement === document.body) searchInput.current?.focus();
    }
  }, [mutation.isSuccess]);
  const savedOutsideChoices = selected && ((!selected.active && !includeInactive) || (type && selected.categoryId !== categoryId));
  const listError = choices.isError && !choices.isFetchNextPageError;
  const placeholder = unavailable ? "Select a material category first" : `Search ${pluralLabel}`;
  const loading = interactive && (searchPending || choices.isPending);
  const searchError = interactive && listError ? `Could not load ${pluralLabel}.` : undefined;
  const hasNextPage = choices.hasNextPage && !searchPending;
  const hasActions = interactive && (hasNextPage || (allowClear && value) || canCreate);
  const actions = hasActions && <>
    {hasNextPage ? <Button type="button" size="compact" variant="quiet" busy={choices.isFetchingNextPage}
      onClick={() => void choices.fetchNextPage().then(result => {
        if (!result.hasNextPage) searchInput.current?.focus();
      })}>{choices.isFetchNextPageError ? "Retry loading more options" : "Load more options"}</Button> : null}
    {allowClear && value ? <Button type="button" size="compact" variant="quiet"
      onClick={() => { updateSelection(null); searchInput.current?.focus(); }}>Clear {choiceLabel}</Button> : null}
    {canCreate ? <Button type="button" size="compact" variant="quiet" onClick={() => {
      mutation.reset();
      setCreation({ scope, name: "" });
    }}>Add {choiceLabel}</Button> : null}
  </>;
  return <div className="material-master-select">
    <SearchCombobox label={fieldLabel} value={selected} query={inputQuery ?? (selected ? optionLabel(selected) : undefined) ?? (value ? "Saved selection" : "")}
      items={items} itemKey={optionKey} itemLabel={optionLabel} renderItem={optionLabel} placeholder={placeholder}
      disabled={!interactive || mutation.isPending} retainSelectionWhileTyping inputRef={searchInput} loading={loading}
      error={searchError} onRetry={() => { searchInput.current?.focus(); void choices.refetch(); }} describedBy={`${id}-state`}
      onChange={updateSelection} onQueryChange={text => setQuery({ scope, text })} onDismiss={() => setQuery(null)}
      popupActions={actions ? <div className="material-master-select__actions">{actions}</div> : undefined} />
    <div id={`${id}-state`} className="ui-field__hint">
      {unavailable ? <span>Select a material category to choose its type.</span> : null}
      {savedOutsideChoices ? <span>{selected.active
        ? "This saved type is unlinked or belongs to another category. Select a matching type to replace it."
        : "This saved selection is inactive. Select an active option to replace it."}</span> : null}
      {value && selection.isPending ? <span role="status">Loading saved selection…</span> : null}
      {value && (selection.isError || (selection.isSuccess && !selected)) ? <span role="status">
        Saved selection unavailable. <Button type="button" variant="quiet" size="compact" onClick={() => void selection.refetch()}>Retry saved selection</Button>
      </span> : null}
    </div>
    {adding ? <div className="knowledge-material-add">
      <Field id={`${id}-new`} label={`New ${choiceLabel}`}>{props => <Input {...props} ref={createInput} maxLength={200}
        value={creation.name} disabled={!interactive || mutation.isPending}
        onChange={event => setCreation({ scope, name: event.target.value })} />}</Field>
      <div className="knowledge-material-actions">
        <Button type="button" variant="secondary" disabled={!interactive || !creation.name.trim()} busy={mutation.isPending}
          onClick={() => mutation.mutate({ name: creation.name, categoryId, scope })}>Save {choiceLabel}</Button>
        <Button type="button" variant="quiet" disabled={mutation.isPending} onClick={() => {
          setCreation(null);
          searchInput.current?.focus();
        }}>Cancel</Button>
      </div>
      {mutation.error ? <InlineMessage role="alert" tone="error">{mutation.error.message}</InlineMessage> : null}
    </div> : null}
  </div>;
}
