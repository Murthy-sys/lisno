# Designer-only saved estimate drafts

Approved specification [Private drafts in Add / edit estimate items](../specs/2026-12-05-private-designer-estimate-drafts-design.md).

## 1. Define the private draft and submission contract

**Owner** Primary agent. Establish the contract before independent implementation.

- Trace both drawer modes through pricing, save, resume, discard, and submit. Identify shared readers and side effects, including current quotation, Sales and Super Admin estimates, Client review, exports, project totals, and notifications.
- Define a private draft record keyed by stable project, estimate, and author IDs. Include drawer mode, selected line identity, validated inputs, reason, draft version, shared estimate and approval versions, and a stable submission receipt. Use the established estimate entry and pricing rules. Return private data only through the author-scoped draft API.
- Define how saved legacy Designer edits are identified from the recorded author, stored draft marker, current version, and trustworthy baseline. Use explicit recovery when that evidence cannot separate private changes from shared work. Keep any live remediation or migration out of implementation scope until separately authorized.

## 2. Implement private persistence and authorization

**Owner** Backend implementer. Own private draft storage, estimate service and route changes, operation registry, OpenAPI, and backend coverage.

- Add author-scoped read, save, and discard actions. Require the current Designer assignment and relevant operation permissions on every request. Check draft versions on writes and include their shared source versions when reading or saving. Handle assignment changes and stale shared versions without leaking or discarding private data.
- Keep the draft save path separate from shared estimate persistence. Reject or redirect old Designer drawer save paths that would write private data to the shared estimate. A save or discard must create no shared price, line, task, notification, or publication change. Keep sensitive fields out of logs and shared project responses.
- Reuse the existing immutable priced proposal for existing-item submission and the established new-item quotation flow for add-item submission. Repricing or source changes require the Designer to review updated values. Bind the submitted action to the exact draft and source versions and a stable retry key. Record the handoff before clearing the draft, preserve recoverability on failure, and keep delivery retries on the existing review round.
- Implement the scoped recovery behavior for legacy unpublished drafts where the historical source and author are verifiable. Verify that ambiguous legacy state does not disclose draft-only contents through ordinary reads.

## 3. Wire up the Designer drawer

**Owner** Frontend implementer. Own the drawer, workspace integration, private query keys, API client, and rendered tests.

- Provide **Save draft**, **Resume draft**, and **Discard draft** in both modes. Restore the selected line, reason, and values from the private response. Keep the private query scoped to the authenticated user, project, and estimate, and remove its cached data when access changes.
- Keep private save responses out of shared estimate caches. Refresh appropriate shared and approval views only after a successful submission. Retain local edits on transient failure. Show the recovery action for a stale draft or legacy source and keep keyboard focus predictable when leaving or reopening the drawer.
- Keep existing approval notes, approver routing, and Client review behavior. Verify loading, empty, saved, stale, discard, retry, and lost-assignment states.

Work on tasks 2 and 3 can proceed in parallel after the primary agent settles the contract. Writers own separate backend and frontend paths. The primary agent owns shared contracts and integrated checks.

## 4. Verify privacy and handoff

**Owner** Primary agent, with independent integrity review and verification in Mode A.

- Run isolated Mongo replica-set tests with unequal projects and different identities. Verify that saves and discards leave shared lines, totals, quote evidence, and downstream task state unchanged. Check direct and indirect reads for the assigned Sales estimator, Super Admin, other Designers, replacement assignee, and linked Client. Test stale tabs, reassignment during saving or submitting, legacy recovery, and duplicate submission with one reviewer task.
- Exercise add-item and existing-item save, resume, discard, and submission through the real drawer paths. Check keyboard and narrow layouts in rendered tests, and run a local browser check with fixture data. Retest percentage routing, reviewer authorization, and Client approval with the existing approval suites.
- Run frontend and backend typecheck and builds, relevant tests, and `git diff --check`. Compare failures to the existing worktree baseline. Do not run live cleanup, send Client messages, or deploy during verification.
