# Designer and Procurement material sign-off implementation

[Approved specification](../specs/2026-12-06-designer-procurement-material-signoff-design.md)

## 1. Pin the source and contract

**Primary and backend contract owner.** Reuse `readDesignSignoff` for the current Client signature and design digest. Resolve approved estimate lines through the existing approved procurement source and join material requirements using `readProjectMaterialDemand`. Use project, approved source-line key, Main Line ID and material item ID as the material identity and pin material revision and specification evidence. The demand reader already resolves project-selected brand variants and calculates consumption, pack size and minimum order quantity. Use it to distinguish a confirmed absence of applicable materials from an incomplete or ambiguous material configuration. An approved work rate and a vendor's current catalogue price cannot establish an approved material-price baseline. Use an existing comparable approved material amount when present. Otherwise mark the comparison unavailable and route it for explicit review. Keep the existing basket budget override and commercial approvals. The repository audit found basket-level limits and no applicable per-material price-variation policy, so the approved default is Designer review.

Define the shared request and response contract for scope, draft revision, item and proposal versions, template schema, item decisions, status, attachments and readiness. Define exact project assignment and document-access checks through the authorization registry. Reuse the same assignment source as the Procurement project workspace. Treat the scope as unavailable if the project has no eligible Procurement assignee. Preserve historical signed-off and issued work and use the new gate at the next applicable sign-off. The review queue can read submitted batches before work release.

**Done when** test fixtures can identify two distinct materials on one approved work line, identical-looking materials on separate lines, an unmapped material, a stale revision and an unavailable price comparator. State which source and material version each write compares. Steps 2 and 3 can proceed in parallel once this contract is frozen.

## 2. Store and publish question templates

**Template backend ownership.** Implement versioned draft and published templates with initial D01–D14, P01–P19 and A01–A07 definitions from the attachment and their conditional detail inputs. Reuse the vendor induction question configuration patterns where the shared controls fit. Store material templates independently of vendor induction requests. Enforce supported control and rule types, unique IDs, valid dependency references, explicit selector precedence and conflicts, safe calculation rules, and Super Admin publication permissions. Pin the selected template to each draft version and preserve exact question snapshots in submissions.

**Template UI ownership.** Add Super Admin category filters and draft/publish editing in the existing Configuration experience using existing controls. The same stage form renderer consumes the resolved template in the Designer and Procurement views. Verify that a template edit does not change a submitted answer, and test conditional required fields, hidden-field handling, file rules and calculated values.

## 3. Implement batches, reviews and item decisions

**Workflow backend ownership.** Implement project batch headers, editable draft state, and append-only submitted item revisions and decisions. Use a dedicated bounded persistence shape for these records and for template revisions. Reuse the existing audit and attachments infrastructure. Index authoritative lookup and idempotency keys by project/source, item and revision, and queue reads by assigned project and status. Avoid unbounded response histories in a mutable project document.

Implement project-scoped template/detail/history reads, draft create and save, requirements submission, immutable Procurement responses and resubmission, Designer decisions, clarification and cancellation. Use existing authenticated upload handling and verify ownership of references before committing responses. Derive batch state from individual material decisions. Validate finite fixed-precision quantities and approved pack conversion on the backend. Calculate INR totals and comparable price variations in integer paise. Require approval for changes, record required sample verification and block unresolved availability, vendor, delivery, quantity, or specification issues. Revalidate current assignments and source under the transaction fence. Emit one audit record and one notification per intended recipient on a committed transition. Reject stale or unauthorized commands without leaking project details.

**Done when** backend tests cover draft and submit, exact match, partial availability, substitutions and price differences, clarification, rejection and resubmission, independent item decisions, sample and feasibility checks, historical revisions, actor permissions, stale source and concurrent replay. Every state transition returns the next actionable item state.

## 4. Integrate Designer and Procurement views

**Designer UI ownership.** Extend the existing Designer design sign-off section after Client sign-off. Support multi-material draft and submission, checks for finalized requirements, displayed questions by stage, item-level status, original-versus-proposed comparisons, price differences, vendor and date, decisions, remarks and revision history. Keep the existing Designer design signature as the final project handoff.

**Procurement UI ownership.** Add Material sign-off to Procurement Projects. Show assigned requests before work release, with item status, submitted date, Designer and material context. Reuse the approved vendor picker, attachment controls and existing tables and side panels. Implement conditional feasibility questions, partial quantity fields, substitutions, clarifications and revised responses. Consume the versioned contract and invalidate workflow, review queue and procurement readiness after actions. Render scoped source blocks clearly.

These views can be built in parallel after Step 1, using the agreed template renderer and workflow payloads. Assign the renderer to one owner and integrate both views against it. Verify role visibility, keyboard form flow, failure and stale states, and item-specific approvals in rendered tests.

## 5. Gate project release and orders

**Gate backend ownership.** At transaction boundaries, integrate batch readiness with the existing Designer sign-off and extend the line-level Procurement requirements guard for affected materials. Cover direct PO create and revision, request submission and issue-from-request, and basket work-order and PO issuance paths. Validate the proposed line components and quantities against approved item and proposal versions, including material or brand substitutions, rather than matching only the work line. Keep prepared drafts subject to current checks when issued. An item being approved does not release another item or bypass existing work-order, payment, vendor, or budget authority. Check historical replay and historical issued snapshots separately.

**Done when** tests show that unavailable, unapproved, changed and cross-project materials cannot be committed through alternative paths, while an eligible approved item can be issued without changing Client totals or historical orders. Include the existing no-applicable-material and legacy sign-off paths.

## 6. Integrate and verify

Confirm every initial question and conditional requirement against the attachment. Run the end-to-end **Client sign-off → Designer batch → Procurement review → Designer item decision → Designer sign-off → order** flow with an assigned Designer and Procurement user. Include two unequal materials, one substitution, one price change, clarification and resubmission, one independent approval, and attempts from wrong-role and out-of-project identities. Exercise template publication, authenticated uploads, version and audit views, deduplication, real replica-set transactions, and ordering denial after a stale revision.

Run the focused suites, existing sign-off and Procurement regressions, backend and frontend typechecks and builds, and git diff --check. Use Chromium at desktop and mobile widths for both staff views and template management. Run an independent integrity review before final verification. Use isolated test data and no live mutation. Report exact results, any baseline errors, and any required rollout step.
