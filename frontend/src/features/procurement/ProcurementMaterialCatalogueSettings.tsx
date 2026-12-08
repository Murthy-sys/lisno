import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { ApiError } from "../../api/client";
import { Button } from "../../components/ui/Button";
import { Dialog } from "../../components/ui/Dialog";
import { Checkbox, Field, Input, Select } from "../../components/ui/Field";
import { InlineMessage } from "../../components/ui/InlineMessage";
import { MaterialMasterSelect } from "../ai-estimator-knowledge/MaterialMasterSelect";
import { materialMasterApi, materialMasterKeys, type MaterialMasterKind, type MaterialMasterOption } from "../ai-estimator-knowledge/materialMasterApi";
import { knowledgeQueryKeys } from "../ai-estimator-knowledge/knowledgeQueryKeys";

function MaterialMasterEdit({ option, onClose }: { option: MaterialMasterOption; onClose: () => void }) {
  const id = useId();
  const client = useQueryClient();
  const [name, setName] = useState(option.name);
  const [categoryId, setCategoryId] = useState(option.categoryId);
  const [order, setOrder] = useState(String(option.displayOrder));
  const [active, setActive] = useState(option.active);
  const mutation = useMutation({
    mutationFn: () => materialMasterApi.update(option.id, {
      expectedVersion: option.version,
      name: name.trim(),
      displayOrder: Number(order),
      active,
      ...(categoryId && categoryId !== option.categoryId ? { categoryId } : {})
    }),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: materialMasterKeys.all }),
        client.invalidateQueries({ queryKey: knowledgeQueryKeys.materialOptions() })
      ]);
      onClose();
    }
  });
  return <Dialog eyebrow="Material Configuration" title={option.kind === "material_category" ? "Edit material category" : "Edit material type"} busy={mutation.isPending} onClose={onClose}>
    <form onSubmit={event => { event.preventDefault(); mutation.mutate(); }}>
      <div className="ui-dialog__body knowledge-material-grid">
        <Field label="Name" id={`${id}-name`} required>{props => <Input {...props} value={name} maxLength={200}
          onChange={event => setName(event.target.value)} />}</Field>
        {option.kind === "material_type" && <MaterialMasterSelect kind="material_category" value={categoryId}
          allowClear={false} onChange={category => setCategoryId(category?.id)} />}
        <Field label="Display order" id={`${id}-order`} required>{props => <Input {...props} type="number" min={0} max={10000} value={order}
          onChange={event => setOrder(event.target.value)} />}</Field>
        <label><Checkbox checked={active} onChange={event => setActive(event.target.checked)} /> Active</label>
        {mutation.error && <InlineMessage tone="error" role="alert">
          {mutation.error instanceof ApiError ? mutation.error.message : "Could not save the record."}
        </InlineMessage>}
      </div>
      <div className="ui-dialog__actions">
        <Button type="button" variant="quiet" disabled={mutation.isPending} onClick={onClose}>Cancel</Button>
        <Button type="submit" busy={mutation.isPending} disabled={!name.trim() || option.kind === "material_type" && !categoryId}>Save</Button>
      </div>
    </form>
  </Dialog>;
}

export function ProcurementMaterialCatalogueSettings({ onClose }: { onClose: () => void }) {
  const id = useId();
  const [kind, setKind] = useState<MaterialMasterKind>("material_category");
  const [category, setCategory] = useState<MaterialMasterOption | null>(null);
  const [option, setOption] = useState<MaterialMasterOption | null>(null);
  const list = useInfiniteQuery({
    queryKey: [...materialMasterKeys.all, "manage", kind, category?.id],
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => materialMasterApi.list({
      kind, offset: pageParam, limit: 25, categoryId: kind === "material_type" ? category?.id : undefined,
      includeInactive: true, includeUnlinked: kind === "material_type" && !category
    }, signal),
    getNextPageParam: response => response.nextOffset ?? undefined
  });

  if (option) return <MaterialMasterEdit option={option} onClose={() => setOption(null)} />;
  return <Dialog eyebrow="Material Configuration" title="Material categories and types" onClose={onClose}>
    <div className="ui-dialog__body knowledge-material-specifications">
      <div className="knowledge-material-grid">
        <Field label="Records" id={`${id}-kind`}>{props =>
          <Select {...props} value={kind} onChange={event => setKind(event.target.value as MaterialMasterKind)}>
            <option value="material_category">Categories</option>
            <option value="material_type">Types</option>
          </Select>}
        </Field>
        {kind === "material_type" && <MaterialMasterSelect kind="material_category" value={category?.id} onChange={setCategory} includeInactive />}
        {kind === "material_category"
          ? <MaterialMasterSelect kind={kind} label="Find or add a category" onChange={setOption} allowCreate />
          : category?.active && <MaterialMasterSelect kind={kind} categoryId={category.id} label="Find or add a type" onChange={setOption} allowCreate />}
      </div>
      {kind === "material_type" && !category && <p>Choose a category to view its types. Types awaiting a category are listed below.</p>}
      {list.isPending && <p role="status">Loading records…</p>}
      {list.isError && <InlineMessage tone="error" role="alert">Could not load records.{" "}
        <Button variant="quiet" onClick={() => void list.refetch()}>Retry</Button>
      </InlineMessage>}
      {list.data && !list.data.pages.some(page => page.items.length) && <p>No records in this list.</p>}
      <ul className="knowledge-material-specification-fields">
        {list.data?.pages.flatMap(page => page.items).map(entry => <li key={entry.id}>
          <span>{entry.name} · {entry.active ? "Active" : "Inactive"} · Order {entry.displayOrder}</span>
          <Button size="compact" variant="quiet" onClick={() => setOption(entry)} aria-label={`Edit ${entry.name}`}>Edit</Button>
        </li>)}
      </ul>
      {list.hasNextPage && <Button variant="quiet" busy={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>Load more</Button>}
    </div>
    <div className="ui-dialog__actions"><Button variant="quiet" onClick={onClose}>Close</Button></div>
  </Dialog>;
}
