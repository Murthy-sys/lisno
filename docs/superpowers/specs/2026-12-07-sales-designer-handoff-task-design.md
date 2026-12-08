# Move Sales–Designer handoff to Sales tasks

## Goal
Make Sales–Designer handoff a separate Sales task, accessible without opening Continue estimate. Remove the checklist from the estimation editor.

## Current behavior and evidence
`LeadEstimateWorkspace.tsx` imports and renders `SalesDesignHandoff` for the owning estimator_sales user on a non-historical estimate. This places the task in the estimation workflow.
`SalesDesignHandoff.tsx` already implements saving and acknowledgement with project/lead identity checks and version conflict handling. Its Sales API uses the estimate ID as context. Designer presentation is separately mounted in `ProjectWorkflowPanel.tsx`.
The Sales landing route `/estimator-sales` currently renders `LeadDashboard`; this screen has lead/estimate actions, but no separately named Sales tasks section was found. The generic operational task queue is not currently mounted for Sales.

## Proposed behavior
- Add a clearly labelled Sales tasks section to the existing Sales workspace, containing Sales–Designer handoff entries for the user's eligible assigned projects.
- Show project/client context and handoff status from authoritative data. Open the existing checklist in a task panel independent of the estimate editor.
- Reuse the existing checklist and its Save draft / acknowledgement behavior. Keep completed handoffs available for viewing through Sales tasks.
- Remove the Sales handoff component from Continue estimate, including any other live estimate-editor view where the same component is rendered.
- Continue estimate remains an estimation action. No automatic estimate mutation occurs when opening or saving a handoff task.
- Preserve the Designer-side handoff and acknowledgement location and behavior.

## Data, permissions and compatibility
Use stable project, lead, and estimate IDs from authorized source records; never join by name. Preserve existing Sales ownership and backend authorization, version checks, identity checks, and stored acknowledgements. The estimate-scoped API may remain the persistence context even though the UI moves out of estimation.
Resolve task context from existing authorized list/detail APIs. If those cannot provide an authoritative handoff status/context, add only the minimal read contract required, using the existing authorization boundary. Do not invent status from estimate completion or create a new task engine.
Avoid fetching every checklist solely to build the list; follow current pagination/query conventions. Saving must refresh the visible task status and existing handoff consumers. Revoked access, stale versions, missing project links, loading, empty, and retry states must remain explicit.
No handoff records are deleted or migrated.

## Scope and non-goals
This is a placement/navigation change, not a new approval flow. No changes to checklist fields, required answers, Sales/Designer responsibilities, eligibility timing, estimate calculations/publication, client approvals, notifications, or deadlines. No new dependencies, production writes, emails, seeds, or migrations.

## UX
Use existing compact Lisno task/list and side-panel patterns. A user can open the handoff, save or acknowledge it, and return to Sales tasks without navigating through estimation. Preserve unsaved-change protection, keyboard focus, accessible labels, and responsive layout.

## Risks
Incorrect context could open another project's handoff; retain identity validation and test with different owners/projects. Moving entry points must not strand existing saved handoffs or expose them to unauthorized users. Task status must reflect actual handoff state rather than an inferred estimate state.

## Acceptance criteria
1. Sales–Designer handoff appears under Sales tasks on the Sales workspace and opens independently of Continue estimate.
2. It no longer renders inside the estimation editor.
3. Existing saved answers, draft saves, Sales acknowledgement, and Designer acknowledgement remain functional.
4. Only authorized assigned handoffs are accessible, with correct project/lead/estimate identity.
5. Task status refreshes after successful actions; completed handoffs remain viewable.
6. Estimation and Designer-side functionality remain unchanged.
7. Loading, empty, error, stale, keyboard, mobile and unsaved-change states are handled.

## Verification
Focused Sales workspace, estimate editor, and handoff tests, including two unequal projects/owners and status refresh. Verify rendered task opening/closing and unchanged estimation entry point. Run frontend typecheck/build and diff hygiene; add focused backend authorization/read tests only if a minimal read contract is necessary.

## Assumptions and open decisions
“Sales tasks” means a section in the existing Sales workspace, not the global Critical tasks popup or a new sidebar application. The new task entry reuses the existing checklist. No open product decisions are required for this placement.
