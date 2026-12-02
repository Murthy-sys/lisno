# Sales estimate actions after Client approval

In Sales Estimation, hide **Save draft** and **Submit** once the Client has approved the initial estimate. Keep the approved estimate and its PDF available for review. Sales can still complete the Sales-to-Design handoff in Estimation.

Currently the Sales footer renders its draft action based on draft editability. The submission path separately reserves post-approval publication for the assigned Designer. The **Add / edit estimate items** drawer lets the Designer prepare a quotation revision, so a local drawer edit or ordinary draft save cannot be treated as a request for Sales to act.

## Requested workflow

- Show the existing Sales actions before initial approval, subject to the current validation and permissions.
- After initial approval, restore Sales actions only when the assigned Designer explicitly requests a change to the existing estimate through **Add / edit estimate items**. Use a saved, project-scoped request tied to the approved quotation version. The request must identify the affected item or revision and carry the Designer's reason. Ordinary Designer drafts do not unlock Sales actions.
- Allow the Sales person responsible for the estimate to save and submit the requested revision for Client review. Apply the existing validation and publication safeguards. Preserve the approved estimate as the current baseline until the Client approves the revision. Close Sales editing when the revision is submitted, or when the request is withdrawn or becomes stale.
- Enforce the same action eligibility in the API. Keep the Designer's current direct revision workflow, initial approval, PDF access, and handoff separate.

## Scope and verification

This change applies to Sales Estimation and the Designer's existing-item change workflow. Existing approved projects start read-only for Sales unless there is a valid request. No historical approvals need to be rewritten.

Verify initial approval hides both controls, a Designer draft alone leaves them hidden, an explicit current request restores them for the responsible Sales person, and stale or unrelated users cannot use them. Verify revision submission retains the approved baseline, blocks duplicate submission, and keeps PDF access and the kickoff handoff available.
