# Project Budgets list: image 1 visual match

Status: specification pending approval.

## Goal
Restyle Super Admin `/finance` (image 2) to match image 1's list-page composition and visual treatment, preserving Lisno theme colors and accurate live data. This is distinct from the earlier individual project-budget detail restoration.

## Evidence
`SuperAdminProjectBudgets.tsx` already provides project/date filters, five totals, reconciliation messaging, client/status/stage filters, current-page export, eleven-column table, details navigation and pagination. Its CSS explicitly uses warm background, squared controls/cards and large sparse table rows matching image 2. Current notice precedes cards; image 1 places it after them. Current pagination is fixed at ten with Previous/Next; screenshot shows numbered pages and page-size selection. Current table has no sort controls. These differences require component and scoped style work, not only changing green colors.

## Visual requirements
1. Reproduce image 1's heading with existing/native stack icon, compact subtitle and separate aligned project/date filter group. Retain Lisno dark green for primary actions; use existing typography at compact readable sizes.
2. Five separated compact summary cards: icon tiles, values, explanatory text and utilization badge where authoritative. Match reference borders, restrained depth, proportions and surfaces using Lisno color tokens. Screenshot-specific treatments supersede generic style prohibitions for this task.
3. Move reconciliation message below cards, followed by a slim matching-project/GST/as-of strip. Keep necessary date/filter and financial caveats in compact accessible helper/disclosure content rather than tall repeated paragraphs.
4. Compact filter row with search icon/input, client, budget status, finance stage, More Filters and dark-green Export Current Page. Keep search keyboard-operable; integrate its submit action without the current large separate Search button.
5. Reference table hierarchy: pale themed header, compact alternating rows, project name/ID and stage/utilization badges, client presentation, aligned amounts, recorded/outstanding subtext, clear status pill and outlined single-line View Details action. Preserve all financial columns and real values. Add accessible project/client sort controls only with correct entire-result ordering; never sort just the loaded page while implying global order.
6. Footer matches reference with correct displayed range, page-size control and numbered pagination. Inspect existing API pagination limits/sort contracts before selecting implementation; extend validation/query support only if required for functional controls and preserve authorization/filters. No decorative nonfunctional controls. Omit screenshot overflow menu unless an existing meaningful action can populate it; View Details remains the real action.
7. Keep screenshot composition at comparable desktop width, adapting filter/card layout and table-contained scrolling for tablet/mobile. No page-level overflow. Avoid enlarging fonts/spacing from the supplied screenshot pixels.

## Financial and workflow invariants
Never replace Unavailable with ₹0 merely to match image 1. Portfolio usage can be unavailable while individual reconciled rows show values. Preserve warning, backend totals, GST exclusion, reserved margin, overhead accounting and commitment semantics. No invented usage percentage, project count, dates or example values. Preserve finance stages, query invalidation, URL filters, return navigation, export scope and permissions. Initial payment confirmations remain reachable below the redesigned list.

## Scope and architecture
Primary files: SuperAdminProjectBudgets.tsx/.css and tests; navigation/query API/types only for justified sorting/pagination functionality. Reuse current semantic controls, icons and theme; no new dependency needed. Scope styles to this Super Admin list and guard against shell specificity collisions. Preserve the individual project detail design and all unrelated dirty changes.

## Risks, assumptions and failure states
A visual match cannot override truthful unavailable amounts or inconsistent sample pagination in image 1. Numbers/counts must reflect actual results. Sorting must be stable with ID tie-breaks, pagination reset on filter/sort/page-size changes, and stale displayed data clearly identified. Existing loading/error/empty/access-loss states remain usable. If server contract expansion is material, document exact scope during planning before implementation.

## Acceptance and verification
- Matched-width screenshot comparison confirms header/filter group, five compact cards, notice/context order, toolbar, table badges/actions and footer match image 1 with Lisno colors.
- Desktop/tablet/mobile rendered checks cover long names, large currency values, unavailable/empty/loading/error states, keyboard focus and no page overflow.
- Search/date/filter/sort/pagination/export/details actions work with accurate result scope; test unequal projects and page boundaries.
- Reconciliation warnings and null financial values stay truthful; no calculation changes.
- Focused frontend tests, any affected API tests, typecheck/build and diff checks pass. Record actual checks and limitations; no live mutation, publication, deployment or commit.

## Open decisions
No aesthetic clarification needed: image 1 is the visual target. Planning will reconcile functional sort/page-size controls with current backend capabilities; no fake menu actions or invented financial data.
