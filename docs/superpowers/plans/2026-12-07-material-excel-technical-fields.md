# Material Configuration Excel technical-field parity plan

Status: Implemented and independently reviewed in Mode A; focused verification passed.

Source of truth: [Approved specification](../specs/2026-12-07-material-excel-technical-fields-design.md).

## 1. Establish the workbook mapping and baseline

Owner: primary agent. Dependencies: execution-mode selection.

- Capture dirty paths and relevant existing diffs; preserve prior technical-field and workbook changes.
- Trace template, export, parse, preview and Apply for both Main Line and catalogue workbooks.
- Map the 15 approved field names to applicable saved material-type definitions and existing form values. Preserve material/brand scope and stable identity; do not add duplicate fields or modify definitions automatically.
- Settle shared optional reference metadata and attachment representation before assigning writers. Keep old workbook shapes accepted.
- Confirm that omitted optional cells preserve saved values and the existing definition's units/choices remain authoritative.

Owned areas: `shared/knowledge/materialConfigurationWorkbook.ts`, any necessary shared mapping, and integration documentation. Covers requirements 1–8.

## 2. Backend export, resolution and Apply validation

Owner: backend implementer. Depends on task 1.

- Extend `backend/src/services/material-workbook-labels.ts` and `material-configuration-workbook.service.ts` only where needed for field parity.
- Return complete applicable reference information and populated export values with units and brand/product context.
- Preserve numeric and choice semantics, saved optional values and stable update identifiers through preview and Apply. Distinguish the Product Code selector from a Product Code specification value.
- Validate datasheet references against the destination Main Line and supported file type using existing authenticated attachment infrastructure. Never fetch workbook-provided URLs or local paths.
- Keep authorization, version checks, atomic Apply and unchanged-row detection intact. Map invalid fields, units and attachment references to the relevant workbook row/column.
- Add regression coverage in `backend/tests/material-configuration-workbook.replica-set.test.ts` and focused helper tests as appropriate.

Ownership: `backend/` only. No shared/frontend writes without coordination. Covers requirements 1–8.

## 3. Template, export file and parser parity

Owner: frontend implementer. Depends on task 1; can run alongside task 2 after the contract is settled.

- Update `frontend/src/features/procurement/materialWorkbookSheets.ts`, `materialWorkbook.ts` and reference generation as needed.
- Reuse Material Specifications and Specification Master sheets. Show applicable field labels, formats, units and choices clearly; examples must not become imported defaults.
- Keep material-row links and brand/product identity intact in generated and parsed files. Round-trip saved datasheet references with readable guidance for uploading a new PDF through the form.
- Preserve compatibility with older workbooks and the existing preview/apply screen. Add no navigation, toolbar or unrelated UI changes.
- Extend `materialWorkbook.test.ts` and `MaterialWorkbookPanel.test.tsx` with real workbook generation/parsing and rendered preview behavior.

Ownership: `frontend/` only. Covers requirements 1–8.

## 4. Integrate and review

Owner: primary agent; integrity reviewer in Mode A, inline review in Mode B. Depends on tasks 2–3.

- Trace representative workbook values from form/export through parse, preview, Apply and reopened material data.
- Test two distinct material types and Main Lines with different brands/products; confirm there is no cross-record assignment or attachment leakage.
- Check unchanged export/import is a no-op, omitted fields retain data, invalid inputs fail explicitly, and no Main Line pricing specification records are changed.
- Resolve review findings before final verification.

## 5. Verify the integrated result

Owner: verification runner in Mode A, primary agent in Mode B. Depends on task 4.

- Backend focused: `npm test -- tests/material-configuration-workbook.replica-set.test.ts` plus changed helper tests; use an isolated replica set for transactional Apply checks.
- Frontend focused: `npm test -- src/features/procurement/materialWorkbook.test.ts src/features/procurement/MaterialWorkbookPanel.test.tsx` plus any affected reference/parser tests.
- Run `npm run typecheck` and `npm run build` in both affected workspaces.
- Exercise the existing upload/preview/apply interaction with isolated data and confirm imported values appear when reopening Material Configuration. Do not mutate live user records for QA.
- Run `git diff --check` and inspect `git status --short`. Report exact results, remaining limitations and temporary artifacts. No lint script exists.

## Parallel execution and boundaries

Keep one parent task in progress. Only tasks 2 and 3 run in parallel, after task 1 establishes the shared contract. In Mode A use native agents with the ownership boundaries above, followed by sequential integrity review and final verification. In Mode B execute inline.

No new dependencies, definition activation, migrations, backfills, seeding, service restarts, deployment, commits or external communication are included. No unrelated UI or financial behavior changes.

## Implementation and verification evidence

- Export includes applicable empty fields and saved custom choices, units, brand/product context and Main Line-scoped attachment filenames. Empty optional entries are omitted from import commands; filename cell notes are export-only.
- Saved definitions remain authoritative. Items without saved specification values expose their applicable active definition. No definitions or Main Line pricing technicalDetails are created or modified.
- Existing sheets explain Product Code selectors versus specification values, custom choices and PDF references. Generated specification/reference sheets enforce the existing 5,000-row limit.
- Review corrections preserve custom choice identities during unchanged and partial multi-choice edits. Resolved file fields whose saved key or label normalizes to Technical Datasheet require a same-Main-Line PDF, including legacy JSON imports; generic file fields retain their existing semantics.
- Backend: `npm test -- tests/material-configuration-workbook.replica-set.test.ts` passed 13 tests after isolated replica-set listener escalation. Frontend: `npm test -- src/features/procurement/materialWorkbook.test.ts src/features/procurement/MaterialWorkbookPanel.test.tsx` passed 26 tests.
- Both workspaces: `npm run typecheck` and `npm run build` passed. `git diff --check` passed; existing dirty worktree retained. Independent integrity review reported no remaining confirmed blockers.
- Evidence covers real XLSX generation/parsing, rendered preview/apply with mocked HTTP, and transactional persistence/reopen in isolated backend tests. These were separate checks, not a single end-to-end browser run. Full workspace suites and real-browser visual checks were not run; no layout changes were made.
- Frontend build retains large-chunk warnings (main bundle approximately 4.27 MB). No lint script exists. Logs: `/private/tmp/lisno-excel-final-*.log`; ignored build outputs under backend/dist and frontend/dist plus TypeScript caches.
- No dependencies, live data mutations, migrations, restarts, commits or deployment performed.
