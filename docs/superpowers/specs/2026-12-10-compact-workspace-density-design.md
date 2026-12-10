# Compact workspace density

## Goal
Show more useful content within the same viewport by reducing oversized typography and unnecessary spacing across authenticated Lisno workspaces while retaining readability and usable controls.

## Current behavior and evidence
- Initial `git status --short` is clean.
- `frontend/src/styles/global.css` defines 14px body text, 24px page headings, 18px section headings, 36px controls, and spacing steps from 4px to 64px. Legacy semantic typography aliases coexist with the newer scale.
- `frontend/src/components/layout/common-shell.css` defines a 240px sidebar, 56px topbar, 46px navigation rows, 49px group triggers, and substantial brand-area padding. Content padding is already relatively compact at 8px/12px.
- `frontend/src/styles/index.css` contains feature rules with explicit rem padding and gaps, including 20px estimate-panel padding and workspace gaps. Changing tokens alone will leave inconsistent density.
- `frontend/src/styles/base.css` preserves 44px coarse-pointer/mobile controls and 16px form input text.
- These are source findings; rendered baseline measurements remain required before implementation comparisons.

## Scope and assumptions
Assume the request applies across authenticated application workspaces, with desktop/laptop information density the priority. Cover shared typography, navigation, headers, panels, forms, tables/lists, tabs, dialogs and drawers, plus feature overrides that defeat the shared compact scale. Preserve existing layouts and visual hierarchy.

Exclude login/public pages, printed/exported documents, generated customer artifacts, business logic, data/API contracts, permissions, and feature redesigns. No dependencies or density settings are needed.

## Recommended approach
Update the existing shared density tokens and semantic aliases, then reconcile conflicting feature rules. Scope adjustments to authenticated workspaces where shared tokens also affect excluded surfaces. This keeps compactness consistent and maintainable.

An alternative is isolated page-by-page overrides: lower initial blast radius but leaves inconsistent sizing and repeated rules. Do not use CSS zoom, transforms, or a smaller root font size as a shortcut; these also shrink unrelated dimensions and accessibility targets.

## Requirements
1. Desktop body/table/form text targets 13px with approximately 1.4–1.45 line height. Metadata stays at least 12px; already smaller incidental labels must not shrink further. Page headings target 20px and section headings 15–16px. Keep existing font families and weights unless wrapping requires a bounded adjustment.
2. Desktop standard controls target 32px, compact controls 28–30px, navigation rows 36–38px, and topbar 48px. Keep labels readable and icons aligned. Sidebar may narrow to 220px if long navigation labels remain readable.
3. Typical panel padding targets 12px, section gaps 12–16px, field gaps 4–6px, and table/list vertical cell padding 6–8px. Remove redundant nested padding and empty header space. Do not blindly reduce every spacing token or constrain rows with multiline content.
4. Keep existing compact outer content gutters; recover space primarily inside oversized sections. Retain comfortable separation between unrelated groups.
5. Preserve at least 44px touch targets on coarse-pointer devices and mobile form input text at 16px. Tighten surrounding mobile spacing without shrinking touch controls.
6. Preserve complete labels, amounts, validation messages, focus indicators, scroll access, keyboard interaction, and loading/empty/error states. Avoid new clipping or page-level horizontal overflow. Tables may retain intentional horizontal scrolling.
7. Keep content, actions, sorting, filters, workflow values, and responsive behavior functionally equivalent. No new decoration, animations, icons, colors, or font dependencies.

## Acceptance criteria and verification
- AC1: Representative desktop dashboard, Configuration table/form, estimate workspace, project list/detail, and dialog show the compact typography and spacing consistently, including legacy-token consumers.
- AC2: Compare identical content and state at 1366×768 and 1440×900, at 100% browser zoom. Target at least 15% more complete visible rows in a representative populated table/list; confirm a dashboard and estimate view reveal more content vertically. Record measured before/after counts and heights rather than claiming token changes alone prove density improvements.
- AC3: At 390px mobile and 768px tablet widths, long labels and validation states wrap correctly, touch controls remain usable, and no new page overflow appears. Check desktop at 200% zoom for readable, reachable content.
- AC4: Rendered checks cover navigation, form entry, table actions, dialog focus/close, and responsive layout. Existing keyboard and accessible names remain intact.
- AC5: Frontend typecheck, relevant component/style regressions, frontend suite and production build pass; `git diff --check` passes. No lint script exists, so no lint success will be claimed.
- AC6: Excluded public and exported surfaces remain unchanged; any shared-token reach is inspected and isolated as needed.

## Risks and constraints
Unlayered feature CSS can override shared layered rules, so inspect computed styles. Smaller text may reduce readability; prioritize whitespace reduction and keep the stated text floors. Fixed-height widgets, sticky headers, and virtualized content may rely on existing dimensions and require corresponding bounded adjustments. Meaningful visual comparisons require populated, non-sensitive local fixtures; report any unavailable role/state coverage.

## Data, API, migration, and rollback
Presentation-only change. No persistence, API, authorization, financial calculations, migrations, external writes, or deployment. Rollback consists of reverting only the scoped implementation changes.

## Open decisions and approval boundary
No blocking product decisions: use the proposed compact default and accessibility limits. This artifact is the specification only. Create the separate task plan after specification approval, then obtain the execution-mode choice under AGENTS.md before implementation.
