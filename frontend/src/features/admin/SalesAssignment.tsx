import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "../../api/client";
import type { AdminProjectSummary } from "../../api/types";
import { Button } from "../../components/ui/Button";
import { adminProjectKeys, getEstimatorOptions } from "./adminProjectsApi";
import "./salesAssignment.css";

export function SalesAssignment({ project }: { project: AdminProjectSummary }) {
  const cache = useQueryClient();
  const [open,setOpen] = useState(false);
  const [search,setSearch] = useState("");
  const [offset,setOffset] = useState(0);
  const [owner,setOwner] = useState("");
  const [reason,setReason] = useState("");
  const [confirm,setConfirm] = useState<{id:string; previous:string|null; name:string}>();
  const page = { limit:20,offset };
  const options = useQuery({
    queryKey:adminProjectKeys.estimators(search,page),
    queryFn:()=>getEstimatorOptions(search,page), enabled:open
  });
  const current = project.estimator?.id ?? null;
  const selected = options.data?.items.find(u=>u.id===owner);
  const transfer = useMutation({
    mutationFn: async () => {
      if (!confirm || confirm.previous !== current || !project.lead) throw new Error("Sales ownership changed. Review the new owner.");
      await apiClient.put("/admin/projects/"+encodeURIComponent(project.id)+"/sales-owner",{
        commandId:confirm.id, confirmed:true, leadId:project.lead.id, ownerId:owner, expectedOwnerId:confirm.previous, reason:reason.trim()
      });
      return confirm.name;
    },
    onSuccess: async () => {
      setConfirm(undefined); setOpen(false); setReason(""); setOwner(""); setSearch(""); setOffset(0);
      await Promise.all([adminProjectKeys.all,["sales-performance"],["leads"],["project-status"]]
        .map(queryKey=>cache.invalidateQueries({queryKey})));
    },
    onError:()=>cache.invalidateQueries({queryKey:adminProjectKeys.detail(project.id)})
  });
  const reset = () => {setConfirm(undefined); transfer.reset();};
  return <section className="sales-assignment" aria-label="Sales assignment">
    <h3>Sales assignment</h3>
    <p>Current owner · {project.estimator?.name ?? "Unassigned"}</p>
    {transfer.isSuccess && <p role="status">Assigned to {transfer.data}.</p>}
    {!open ? <Button variant="secondary" disabled={transfer.isPending} onClick={()=>{reset(); setOpen(true);}}>Change Sales owner</Button> :
      <fieldset disabled={transfer.isPending}>
        {!confirm ? <>
          <label>Find Sales staff<input type="search" value={search} onChange={e=>{setSearch(e.target.value);setOffset(0);setOwner("");}}/></label>
          {options.isError ? <p role="alert">Sales staff could not be loaded. <button onClick={()=>void options.refetch()}>Retry</button></p> :
          <label>New Sales owner<select value={owner} onChange={e=>setOwner(e.target.value)}>
            <option value="">{options.isPending?"Loading Sales staff…":"Select a Sales user"}</option>
            {options.data?.items.filter(u=>u.id!==current).map(u=><option key={u.id} value={u.id}>{u.name} ({u.email})</option>)}
          </select></label>}
          {offset>0 && <Button variant="secondary" onClick={()=>{setOffset(offset-20);setOwner("");}}>Previous users</Button>}
          {options.data?.pagination.hasMore && <Button variant="secondary" onClick={()=>{setOffset(offset+20);setOwner("");}}>More users</Button>}
          <label>Reason for assignment<textarea maxLength={500} value={reason} onChange={e=>setReason(e.target.value)}/></label>
          <Button disabled={!selected || !reason.trim()} onClick={()=>selected && setConfirm({id:crypto.randomUUID(),previous:current,name:selected.name})}>Review assignment</Button>
        </> : <>
          <p>Transfer {project.name} and its open Sales tasks to {confirm.name}?</p>
          <p>{reason}</p><p>Previous actions and approvals keep their original authors. Bonus entitlement remains pending.</p>
          {confirm.previous !== current && <p role="alert">Ownership changed. Cancel and review the current assignment.</p>}
          <Button disabled={confirm.previous!==current} onClick={()=>transfer.mutate()}>Confirm assignment</Button>
        </>}
        <Button variant="secondary" onClick={()=>{reset();setOpen(false);setOwner("");setReason("");}}>Cancel</Button>
        {transfer.error && <p role="alert">{transfer.error.message}</p>}
      </fieldset>}
  </section>;
}
