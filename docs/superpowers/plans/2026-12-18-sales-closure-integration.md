# Sales workflow and vendor closure | Slides 8–13

18 December 2026 · Awaiting plan approval · Implementation pending

[Approved specification and acceptance criteria](../specs/2026-12-18-sales-closure-integration-design.md)

## Boundaries

Keep Configuration and Material Configuration untouched in every role. Exclude their tabs, navigation, code, permissions, APIs, settings, catalogues and records from edits and fixture writes. Never open either tab. Preserve the initiation form and all approval, procurement, payment and closure controls. No production changes, external messages, real payments, historical import or deployment.

Keep six decisions pending. Do not set the bonus pool or its setter, select the beneficiary after reassignment, assign payment authority, calculate compensation for unanswered surveys, allow sharing after refused consent or define handover scoring.

## Sequence and ownership

### T0 · Baseline and contracts | AC1–AC5

Integration owner first. Record dirty paths, relevant diffs, protected hashes, existing role grants and baseline failures. Review changes before assigning files. Trace the completion queue and its transaction boundaries, case study consumers, survey delivery paths, ownership writes and vendor prerequisites. Inventory existing eligible read-only references for the local vendor scenario. Check fixture helpers for indirect protected writes.

Define the blocked queue response, shared match criteria, notification event identity and reassignment command with conflict responses. Reserve shared models and repositories, application and route registration, authorization manifests, common types, OpenAPI and shared query keys for integration. Publish the working brief and file ownership before edits.

### T1 · Completion queue | AC1

Completion owner after T0. Update project-completion.service and ProjectCompletionPage. Preserve ordering and pagination while isolating known project-specific finance and approval errors. Where a failure can invalidate the transaction, separate the authorized page selection from isolated summary reads and revalidate access. Keep the project visible with a safe reason, retry and disabled mutations. Propagate unexpected, infrastructure and access failures. Recheck current evidence on every closure or scope write.

Verify mixed pages, all blocked, pagination, repaired records on retry, stale writes and denied access. Prove one corrupt record leaves other eligible actions available without invented financial values.

### T2 · Matching and sharing | AC2

Case study owner after T0. Centralize eligibility and ranking in the case study domain and routes. Apply it to Sales suggestions, detail, preview and share creation. Update CaseStudies and CaseSharing to prompt for missing inputs. Require completed status, Ready evidence, both photos, affirmative consent, matching normalized BHK and tier, known budget within the existing 20% tolerance and eligible builder or locality. Reject conflicting cities and distant fallback results. Rank exact matches first and show up to three.

Test both budget boundaries, sparse results, same-name locations in other cities, nearby evidence and changes between preview and sharing. Recheck consent withdrawal, link access and open logging.

### T3 · Automatic survey delivery | AC3

Notification owner after T0. Trace design-signoff.service, sales-feedback.service, notification events and email dispatcher. Reuse qualifying delivery if present. Record a durable invitation for the eligible signoff and linked client, with a unique retry key. Dispatch after commit through the existing transport. Respect pauses, recheck eligibility before sending and link to the authenticated project survey. Preserve approval when transport fails.

Verify duplicate signoff, delivery failure and retry, disabled delivery, superseded signoff, changed recipient, answered survey and unauthorized access. Check that the two ratings update the correct report once. Use only a local mail capture service.

### T4 · Sales reassignment | AC4

Ownership owner after T0. Use the existing assignment surface if available, otherwise add a scoped Super Admin action outside initiation. Show current and proposed owner, require reason and confirmation, and validate the authorized actor, eligible recipient and expected owner on the server. Reject incompatible states before writing.

Transfer lead, linked project, applicable estimate, pending tasks and derived access atomically. Record actor, time, old and new owner, lead, project and deduplication key. Invalidate stale views. Preserve prior actors, historical approvals, win-time owner and unresolved bonus entitlement. Integrate with Sales performance and ledger reporting.

Verify an older lead, A to B to A, repeated and concurrent commands, rollback, invalid recipient, unauthorized roles, former-owner access, personal and team totals, date boundaries and filtered report parity.

### T5 · Vendor closure preparation | AC5

QA owner after T0. Prepare a separate isolated dummy project and identities with traceable approved quotation, design, vendor order, procurement evidence and PM study. Use existing permitted references only. Avoid helpers that create or change protected catalogue data. Keep the project open with a visible unmet prerequisite. Document every seeded fact. Leave live acceptance and final closure to the browser.

After T1–T4 integrate, exercise the actual vendor path. Verify vendor work and review, procurement readiness, PM handoff, client acceptance and final Super Admin closure. No scope exception, authority override or inserted final decision. Fix in-scope defects and rerun affected checks. Report any unavailable prerequisite explicitly.

### T6 · Integration and automated verification | AC1–AC5

Integration owner after T1–T4 and fixture preparation. Reconcile shared contracts, permissions, indexed reads, error handling, cache refresh and API docs. Test interactions across reassignment, report attribution, notification recipients, private links and vendor closure. Run focused domain, Mongo replica, concurrency, authorization, UI and regression suites, typechecks, available lint, normal builds and local release verification. Compare failures against baseline. Review protected hashes and shared grants.

### T7 · Visible Codex browser walkthrough | AC1–AC5

Integration owner after T6. Use only the visible Codex browser. Confirm isolated database, storage, dummy identities and local-only mail capture. Announce each checkpoint, pause before consequential actions and leave results visible.

1. Show valid and blocked projects together, retry the repaired dummy record and verify the remaining queue.
2. Show matching and excluded studies on a Sales lead. Preview a safe link and verify consent restrictions.
3. Trigger the survey from client signoff, inspect local delivery and retry, submit once and verify the report.
4. Reassign as Super Admin. Show both Sales users’ access and reconcile team totals against dated events.
5. Follow the vendor project through each remaining gate. Confirm closure is disabled early, then submit the handoff, accept as client and close as Super Admin. Reload and verify one decision, end date, readiness, client review and study references, queue removal, Completed listing and eligibility on a second matching lead.

Inspect failed requests and console errors, rerun affected checks after fixes and compare final protected hashes and diffs. Report live actions separately from prepared evidence, automated coverage and unresolved failures.

## Parallel execution

T0 gates all writers. T1–T4 and isolated T5 preparation may run concurrently with disjoint ownership. Serialize shared edits through integration. Run vendor verification on the merged implementation. Keep T6 and T7 sequential with one browser operator. Inline execution follows the same dependencies.
