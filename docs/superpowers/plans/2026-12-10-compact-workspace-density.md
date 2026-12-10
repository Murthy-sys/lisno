# Compact workspace density task plan

Specification: [Approved design](../specs/2026-12-10-compact-workspace-density-design.md).

Status: specification and task plan approved; Mode A selected. Implementation and integrated review finished. Available verification completed with baseline test failures and coverage limits recorded below.

Implementation record:
- Baseline source snapshot preserved at `/tmp/lisno-compact-density/before/src` before product edits. Browser comparisons use synthetic fixtures with real components/styles; full authenticated workflows are separate coverage.
- Shared contract uses new `frontend/src/styles/workspace-density.css`, imported by AppShell, scoped to `@media screen` and `body:has(.ui-common-shell)`. Root defaults stay unchanged to protect public routes and print. Primary owns this file, AppShell, and navigation changes in common-shell.css.
- Feature writer owns index.css, knowledge-configuration-ui.css, knowledge-overview-table.css, and admin-project-grid.css. Actual project list styles were found in the latter rather than admin-home.css. No configuration-shell.css change was needed because its offsets already derive from the measured toolbar size.
- Initial focused verification: 275 shared layout/control/accessibility tests and 104 feature tests passed; frontend typecheck passed. Four additional existing Configuration source-assertion failures are being recorded separately.

## Ownership and boundaries
The primary agent owns scope, the shared CSS contract, integration, and acceptance evidence. In Mode B all work stays inline. In Mode A, assign only explicitly disjoint paths after baseline discovery; shared stylesheet edits stay with one owner. Preserve all existing changes. Current dirty-path set contains only the new specification; this task adds this plan.

No backend, persistence, API, authorization, finance, exported-document, dependency, lockfile, deployment, commit, or production changes. Keep one parent task in progress at a time.

## Dependency-ordered tasks

### 1. Capture baseline and settle stylesheet reach
- Inspect application stylesheet imports, authenticated shell roots, semantic aliases, role overrides, feature overrides, and print/export consumers.
- Record initial status and per-target diffs before editing; identify any new concurrent changes.
- Use populated non-sensitive local fixtures and existing browser tooling to capture identical dashboard, Configuration, estimate, project list/detail, and dialog states at 1366×768 and 1440×900.
- Record computed font sizes, row/control/header heights, visible complete row counts, and vertical content landmarks. Capture mobile/tablet behavior at 390px/768px and excluded public surfaces for comparison.
- Confirm selectors for authenticated scoping, sticky-header dimensions, and any fixed-height or virtualized consumers. Select the representative populated list for the 15% density comparison.
- Ownership: primary agent. No product source changes in this task.
- Acceptance: baseline and affected-path inventory support AC1–AC6; unavailable fixtures or states are explicitly recorded.

### 2. Implement shared compact typography and component spacing
- Depends on task 1.
- Primary-owned candidates: `frontend/src/styles/global.css`, `base.css`, `primitives.css`, `shell.css`, `panel-section.css`, `expansion-panels.css`, and shared UI/dialog styles. Change only those required by the inspected cascade.
- Apply the approved desktop text scale and spacing; reconcile old semantic aliases with new tokens. Scope density to authenticated surfaces where global changes would reach excluded pages/artifacts.
- Tighten panel interiors, field groups, headers, table/list padding, tabs, and dialog/drawer spacing. Keep multiline content intrinsic rather than forcing fixed row heights.
- Preserve mobile/coarse-pointer 44px targets, 16px input text, focus indicators, and readable metadata floors. Do not shrink root text or use zoom/transforms.
- Acceptance: AC1, AC3, AC4, AC6; inspect computed styles and run focused existing shared UI/style tests.

### 3. Reconcile navigation and feature overrides
- Depends on the shared contract from task 2.
- Navigation slice: `frontend/src/components/layout/common-shell.css`, `configuration-shell.css`, and layout components only if dimensions require synchronized behavior. Target 48px desktop toolbar, 36–38px navigation rows, and 220px sidebar only if labels fit. Preserve mobile controls and safe-area handling.
- Feature slice: explicit rules in `frontend/src/styles/index.css`, dashboard styles, and relevant `frontend/src/features/**` styles identified by task 1. Remove competing oversized typography, repeated padding, and excessive gaps while preserving workflows and hierarchy.
- Avoid unrelated restyling and mass replacements. Confirm excluded print/export rules are unaffected.
- Mode A: navigation and feature slices may run in parallel only with disjoint file ownership; `index.css` has one owner. If shared-file changes are needed, route them to the primary agent sequentially. Mode B: perform slices sequentially inline.
- Acceptance: AC1–AC4 and AC6 across the named representative screens; no clipped labels, amounts, controls, or validation messages.

### 4. Integrated visual and interaction review
- Depends on all writers finishing task 3.
- Repeat baseline states at both desktop sizes and mobile/tablet widths, at 100% browser zoom. Measure before/after complete row counts and heights; verify at least 15% more rows in the selected list and more vertically visible dashboard/estimate content.
- Check desktop 200% zoom, long labels, validation, loading/empty/error states, scrolling, sticky headers, and dialog content boundaries.
- Exercise navigation, form entry, table actions, dialog focus/close, keyboard access, and accessible names. Inspect browser console/network failures and distinguish pre-existing issues from regressions.
- Inspect the integrated diff for accidental public/export changes, altered business values, and specificity workarounds. Fix confirmed issues and repeat only affected checks.
- Mode A: use `integrity_reviewer` after writers finish; primary integrates fixes. Mode B: primary performs the review inline.
- Acceptance: AC1–AC4 and AC6 with measured evidence, not token-value assertions alone.

### 5. Final verification and handoff
- Depends on task 4 and all corrective edits.
- Run focused tests first for changed areas, including relevant existing `tokens`, `AppShell`, navigation, Button, Field, PageHeader, PanelSection, Dialog, Drawer, and accessibility tests. Add regression coverage only where it verifies meaningful behavior or a density/accessibility invariant.
- Run `cd frontend && npm run typecheck`, `cd frontend && npm test`, and `cd frontend && npm run build` on the integrated worktree.
- Run `git diff --check` and `git status --short`. No lint script exists.
- Mode A: `verification_runner` performs final verification after review/fixes. Mode B: primary runs it inline.
- Keep ignored browser screenshots/reports in temporary QA locations and report paths; do not commit artifacts or leave unnecessary local services running.
- Report changed files, exact commands/results, before/after density measurements, remaining risks, unrun or unavailable coverage, and that no migration/deployment/external action occurred.
- Acceptance: AC5 plus final reconciliation of every specification criterion. Do not describe partial verification as complete.

## Approval boundary
After task-plan approval, ask the required execution-mode question. Begin product implementation only after Mode A or Mode B is selected.

## Final outcome and evidence

Shared authenticated desktop text is 13px, page headings 20px (18px on mobile), default unstyled metadata 12px, standard controls 32px, topbar 48px, navigation rows 36px, and sidebar 220px. Touch controls retain 44px targets and 16px input text. Existing smaller feature-specific incidental labels remain unchanged. Panels, estimates, Configuration and administrative project rows use tighter spacing. Public and print token defaults remain unchanged. No dependencies, backend changes, migrations, commits, deployments, or external data writes.

Changed product files:
- `frontend/src/styles/workspace-density.css` (new shared screen/authenticated overrides)
- `frontend/src/components/layout/AppShell.tsx` (stylesheet import)
- `frontend/src/components/layout/common-shell.css` (navigation/header density)
- `frontend/src/styles/index.css` (estimate and project-detail spacing)
- `frontend/src/features/ai-estimator-knowledge/knowledge-configuration-ui.css`
- `frontend/src/features/ai-estimator-knowledge/knowledge-overview-table.css`
- `frontend/src/features/admin/admin-project-grid.css`

### Rendered comparison
Chrome with Poppins loaded, identical synthetic fixtures built from actual shared React components and feature CSS/markup; these are not full authenticated role workflows. Compared 1366×768, 1440×900, 390×844, and 768×1024.

| Fixture | Complete rows at 1366×768, before → after | Complete rows at 1440×900, before → after |
| --- | --- | --- |
| Configuration table | 5 → 10 | 7 → 13 |
| Estimate summary | 8 → 9 | 10 → 12 |
| Admin project list | 5 → 5 | 6 → 7 |
| Dashboard component composition | 3 → 5 | 5 → 7 |

Configuration rows measured 81px → 45px; estimate rows 66.9px → 54.2px; project rows 111px → 100.8px. No page overflow across all 32 measured combinations, no JavaScript page errors. Desktop dialog form entry/validation, Escape close, and focus restoration passed. Coarse-pointer 390px and 768px checks confirmed 16px inputs, 44px input/close controls, and no dialog overflow. Long heading wrapped without overflow. A 683×384 reflow-equivalent check passed; native browser 200% zoom was not exercised. Print/public-scope token probes remained 14px body text and 16px spacing before/after. Screenshots inspected for Configuration, estimate, projects, and touch dialog.

### Commands and results
- `cd frontend && npm test -- src/styles/tokens.test.ts src/components/layout/AppShell.test.tsx src/components/layout/navigation.test.tsx src/components/ui/Button.test.tsx src/components/ui/Field.test.tsx src/components/ui/PageHeader.test.tsx src/components/ui/PanelSection.test.tsx src/components/ui/Dialog.test.tsx src/components/ui/Drawer.test.tsx src/components/ui/foundationAccessibility.test.tsx`: 275 passed.
- `cd frontend && npm test -- src/features/admin/AdminProjectsPage.test.tsx src/features/ai-estimator-knowledge/KnowledgeOverviewPanel.test.tsx src/features/ai-estimator-knowledge/KnowledgeFoundation.test.tsx`: 104 passed.
- `cd frontend && npm run typecheck`: passed.
- `cd frontend && npm test`: 8,613 passed, 143 failed across 533 test files. Re-ran all 21 failing files against the immutable pre-change snapshot: 733 passed, the same 143 failure names reproduced exactly, no integrated-only failures.
- Final scoped rerun `cd frontend && npm test -- src/styles/tokens.test.ts src/components/ui/PageHeader.test.tsx`: 15 passed after spacing/mobile-title refinements.
- `cd frontend && npm run build`: passed, including the final metadata safeguard in the generated CSS. Existing large-chunk warning remains.
- `node /tmp/lisno-compact-density/qa.mjs`: passed final browser matrix and interaction checks. CLI attempts encountered harness/runtime setup issues; final successful run used installed Chrome through Playwright's browser library, without adding dependencies.
- `git diff --check`: passed. Final status contains only intended source/spec/plan paths. No lint script exists.

### Artifacts and verification limits
Temporary evidence lives under `/tmp/lisno-compact-density/`: `browser-results.json`, before/after PNGs, `qa.mjs`, `frontend-test.log`, `frontend-baseline-failures.log`, and `frontend-build-final.log`. Build output is ignored `frontend/dist`. QA servers and final browser process were stopped; generated CLI logs were moved out of repository status.

AC1–AC4 have representative component/feature evidence, not exhaustive role, messaging, project-detail workflow, empty/stale/loading state, or native-zoom coverage. AC5 build/typecheck/focused tests pass; the full suite retains 143 reproduced baseline failures. AC6 public/print token parity and screen scoping are verified, but actual purchase-order pagination is unverified: existing WorkspaceTopbar measurement can leave an inline screen-height variable when hidden for print, potentially changing blank outer-frame minimum height by 8px. No purchase-order content styling change or pagination regression was observed. Do not interpret these results as exhaustive application or print verification.
