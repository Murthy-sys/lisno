# Execution workspace: effective information density

## Goal and user feedback
The user reports that typography and whitespace are still too large and supplied an Execution & Work Summary screenshot. Make this operational workspace materially denser through appropriate text hierarchy and layout, rather than merely reducing shared tokens. The earlier compact-workspace change is retained; it did not reconcile this screen's explicit styles or validate this actual workflow.

## Current behavior and evidence
- The screenshot shows an oversized title/icon, four large metric cards, tall filters, large status badges and full-width actions, and generous row/section padding. Only four records occupy most of the supplied image.
- `frontend/src/features/vendor/vendorWork.css` explicitly sets the current title to 24px, metric numbers to 26px, metric minimum height to 76px (with padding/content increasing actual height), filter labels to 15px, filter controls to 46px with 10px vertical padding, table text to 14px, cells to 11px vertical padding, and row buttons to at least 42px. These rules bypass the prior shared density values.
- `VendorWorkPage.tsx` renders `VendorExecutionWorkspace` from `features/execution/ExecutionWorkspace.tsx`; `VendorExecutionSummary.tsx` and `VendorAssignmentList.tsx` own the metrics and work list. Adjacent vendor project list/detail screens reuse the reference header/filter styles and add local overrides in `vendorProjects.css`.
- Existing VendorWorkPage and VendorAssignmentList tests cover workflow actions, visibility, notification opening and order preservation. Those behaviors must remain unchanged.
- Current dirty paths are the seven product files and specification/task-plan documents from the previous compact-workspace implementation. None of the vendor/execution target files is currently dirty. Preserve all previous work and capture target diffs before implementation.

## Scope
Primary: the actual Execution & Work Summary workspace in the screenshot, its metrics, filters, table, pagination, empty/error/loading states and work-opening interaction. Reconcile shared header/filter consumers on vendor project list and project detail so they do not retain conflicting sizes or regress.

Do not claim an application-wide redesign from this bounded pass. Do not change permissions, execution statuses, totals, dates, ordering logic, actions, APIs, financial values, published documents or print content. No new fonts, icons, dependencies, animation or decorative design system. Do not shrink the root font or use CSS zoom/transforms.

## UX direction and requirements
Make the work list the dominant content. Use a small heading, a compact status summary, and a tight filter toolbar before the data. Preserve information hierarchy through weight and alignment rather than large type and containers.

| Element | Desktop target |
| --- | --- |
| Page heading | 18px, weight 600, line-height about 1.3 |
| Page description | 12–13px, line-height 1.4 |
| Section heading | 14px, weight 600 |
| Table content and paragraph text | 12–13px, line-height 1.35–1.45 |
| Filter labels, table headings, secondary metadata | 12px; preserve readability and contrast |
| Summary values | 18px; labels 12px |
| Desktop inputs/actions | 30–32px minimum height, intrinsic growth for wrapped labels |
| Section gaps / panel padding | 8–12px |
| Table cell padding | 6–8px vertically, 10–12px horizontally |

1. Replace the four oversized metric-card treatments with one low-height summary strip of four clearly separated metrics. Keep labels, counts, unavailable/loading states and status meaning. Target approximately 44–52px strip height on desktop; no large circular icon backgrounds. Smaller existing icons may remain where useful. On mobile use two columns with compact spacing.
2. Compress the title area and section disclosure header; remove redundant nested padding and oversized decorative icon containers. Keep Refresh and disclosure affordances clearly operable.
3. Keep search and filters in a single desktop row with labels close to controls. Size columns by content, with search receiving the flexible width. Preserve labels, keyboard access and filtering behavior. Adapt to two or one columns when required.
4. Keep work/project/room/ID relationships and all deadline/status explanations visible. Use aligned text and smaller icons/badges. Row height must grow with content; do not hide metadata or clamp important information merely to hit a density target.
5. Size row action buttons to their labels, with a sensible maximum width and wrapping when needed, instead of filling a wide action column. Keep all action names and enabled/disabled states.
6. Remove negative-margin dependencies between list and pagination where compact spacing would produce overlap. Make the table footer compact and aligned with its list.
7. Apply desktop control reductions only for fine pointers. Coarse-pointer/mobile interactive targets stay at least 44px and text inputs 16px; reduce surrounding spacing rather than touch targets. Table horizontal scrolling may remain where it preserves readable columns, without page-level overflow.
8. Prefer editing/consolidating existing reference rules over adding another competing override layer. Keep all density changes screen-scoped and protect purchase-order print styles. Do not introduce unrelated visual restyling.

## Recommended approach and integration
Reconcile the screen's explicit reference CSS and shared vendor consumers using the approved hierarchy, retaining the current React components and semantic structures where possible. A metric strip can generally reuse the existing definition list. Modify markup only where it materially improves the compact layout or accessibility. Shared-token-only changes are insufficient because the traced selectors override those tokens; further shrinking shared defaults would affect unrelated screens without solving this one.

## Acceptance and verification
- AC1: Render the actual `VendorExecutionWorkspace` (or its real full composition with mocked API/auth boundaries), including the real summary and assignment list. Use synthetic work records matching screenshot content lengths and statuses; never persist screenshot identifiers or customer data as fixtures. Do not substitute generic shared components for the execution screen.
- AC2: At 1691×805, matching the supplied screenshot dimensions, target the table header starting within 220px of the workspace content top and the four-row workspace fitting within approximately 560px, subject to readable long-text wrapping. At 1366×768 and 1440×900, a populated fixture with at least 12 records must show at least 25% more complete rows than the pre-change execution screen. Record measured results, not token estimates.
- AC3: Computed heading, paragraph, metadata, filter, status, action and metric sizes follow the hierarchy above. Ordinary list text remains at least 12px. No clipped status descriptions, deadlines, IDs or action labels; long labels grow rows naturally.
- AC4: Verify desktop, 390px mobile, 768px touch tablet, and 200% browser zoom where tooling supports it. Distinguish a reflow-equivalent check from native zoom. Confirm keyboard navigation, filtering, disclosure, Refresh, row action opening, dialog close/focus restoration, and loading/empty/error states.
- AC5: Check related vendor project list/detail screens, mobile targets, and print-media styling. Run relevant existing vendor/execution regression tests, frontend typecheck/build and `git diff --check`. Compare failures against the current baseline; do not silently repair unrelated baseline failures or claim a green suite if failures remain.

## Risks, constraints, and impacts
The reference stylesheet has several successive overrides; reconcile the full cascade, including mobile rules. Shared reference classes affect project screens, so avoid changes that work only for one page. Reduced action-column width can wrap long status/deadline text; test unequal records and long names. Print shares the stylesheet and must remain isolated from screen-density edits. No data/API/migration impact. Rollback is limited to the new bounded vendor/execution changes and must preserve the earlier density implementation.

## Assumptions and open decisions
Use the screenshot as the primary target and extend the corrected hierarchy only to its shared vendor consumers in this pass. No blocking product choice remains. This is a revised, materially more specific UX specification under the repository approval workflow. Do not create the task plan or implement product changes until this specification is approved; execution-mode choice follows task-plan approval.
