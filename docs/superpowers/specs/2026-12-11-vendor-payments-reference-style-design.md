# Vendor payments reference styling

Status: approved and implemented after task-plan approval and Mode A selection. Final verification evidence is recorded in the corresponding task plan.

## Goal
Restyle the vendor Payments section to follow the supplied reference image while preserving the compact font sizes and spacing already used elsewhere in the vendor screen. Cover both Awarded payments and Payment checks. Retain the established payment workflow and correct work-order accounting.

## Current behavior and evidence
- `VendorPaymentChecks.tsx` mounts `VendorAwardPayments` above the receipt checks section. The latter already has summary metrics, search/filter/refresh, receipt table, evidence, acknowledgement and details dialogs.
- `VendorAwardPayments.tsx` and `VendorAwardPaymentHierarchy.tsx` currently render a plain aggregate row and line-separated Project → Work order → Main Line disclosures. Project headers have counts but no monetary summary.
- `vendorPaymentRequests.css` defines compact 13px body text, 12px metadata, 14px project headings, 16px section headings and 18px summary figures. Preserve this density and the effective compact overrides for Payment checks in `vendorPaymentChecks.css` and shared vendor styles. Preserve 32px desktop controls and 44px coarse-pointer targets.
- The reference adds four summary tiles, green-accented expanded project headers, work-order count badges, aligned inline money columns, a compact inner table treatment and a unified Payment checks surface with green table headers/status badges.
- The reference is visual guidance, not financial evidence. Its sample amounts, percentages and dates are inconsistent and must not be copied. The preceding read-only investigation established one real work order at ₹1,88,800 awarded, ₹37,760 paid and ₹1,51,040 remaining; do not hardcode these either.
- The payment-check API is paginated and filtered; its current page cannot establish complete project/work-order payment totals. The awarded workspace has separate authoritative totals and exact issued-line request targets.

## Confirmed amount hierarchy
- The top Total awarded / Total paid / Total balance figures are cumulative across all projects visible to the signed-in vendor, counting each work order once.
- Work order is the financial tracking boundary. Each work order retains its own awarded total, paid amount, pending balance, next payment, milestones, receipts and requests, even when the same project contains multiple orders.
- Project rows group work orders. Any project header totals are summary-only; never offer a project-level payment request or use cumulative/project balances as a work-order request limit.
- The top Work orders count is cumulative across those projects. A project's badge counts only its own orders.

## Scope and design decisions
### Summary strip
- Four compact tiles: Total awarded, Total paid, Total balance and Work orders, in the reference order. These are cumulative across all vendor-visible projects, not the currently expanded project or work order.
- Use existing vendor icon components or small local SVG additions in that established system; no icon dependency or Lucide installation.
- Use the reference's icon placement, bordered surface grouping and restrained green/amber semantic accents, retaining existing off-white surfaces and compact dimensions. Avoid large decorative icons, gradients, animation and drop shadows.
- Show backend-provided aggregate values independently. If a metric is unknown, show an accessible dash, not zero or a subtotal. Keep one concise review-count notice below the Awarded payments title when necessary.
- Paid and balance rings may show percentages only when awarded total is positive, all three metrics are complete, nonnegative and reconcile. Derive them from those same integer-paise totals, with complementary rounded percentages. Omit rings for incomplete, zero or inconsistent data; do not clamp an invalid value into a plausible percentage.
- Work-order count uses unique returned work-order IDs across all projects, not project count or receipt count. Expanding a project or order and filtering the separate receipt table must not change the cumulative totals.

### Awarded payments hierarchy
- Match the reference's project expansion rows: leading chevron, project title, work-order count badge and right-aligned Total/Paid/Balance separated subtly. Expanded headers receive the green emphasis; collapsed rows use a neutral surface.
- Project header amounts summarize only that project's distinct orders. A metric is available only if every contributing order has that metric; never add only a known subset. These summaries do not transfer money or request eligibility between orders.
- Show the order number as secondary header text only for a single-order project. For multiple orders retain the project name/count and list every order separately inside.
- Preserve Project → Work order → Main Line. Use compact aligned work-order rows with column headings and an accessible View details/disclosure action that reveals the existing Main Line information and request controls. Avoid another full summary block inside the same disclosure level.
- Treat the reference's inner table as styling guidance. This change does not move/duplicate receipt history into the awarded section or label request dates as Paid on. Work-order rows show order identity and its Total/Paid/Balance; receipt dates and acknowledgement statuses remain in Payment checks, where authoritative receipt data exists.
- Main Line details retain Next payment, recipient and Request next payment. Multiple issued work items still require explicit selection. Optional Payment details preserves diagnostics, milestones and history.
- Keep completed/read-only and review statuses concise. Unknown identities/invalid awards remain read-only. Projects remain initially collapsed; no persistent expansion-state feature is added.

### Payment checks
- Match the reference's unified section surface, compact heading/icon, three receipt metrics, aligned search/filter/refresh toolbar, green-tinted table header and semantic status badges.
- Keep existing columns, payment evidence, actual payment/acknowledgement dates, pagination and action behavior. Keep View Details on one line and give the Action column sufficient width.
- Preserve the distinction between receipt total (pending and acknowledged receipts, excluding reversed/unavailable) and total paid in Awarded payments. Do not substitute one for the other.
- Do not add the reference's three-dot menu without a real existing action.

## Typography, responsiveness and accessibility
- Keep the current font family, computed font sizes, line heights, dense row padding and section gaps. Styling changes affect color, borders, icon presentation, alignment and reference-inspired surface treatment, not a return to the screenshot's oversized typography.
- Four summary tiles on wide screens, two columns where needed, one column at the narrowest content width if labels/values cannot fit.
- Project summaries wrap their amounts below identity on narrow screens. Work-order/Main Line content preserves reading order. Wide receipt tables use the existing labelled, keyboard-accessible scroll region; no page-level horizontal overflow.
- Use native disclosures or proper table row disclosure buttons with expanded state and controlled content. Do not nest action buttons inside a summary. Provide visible focus, meaningful repeated-action names and focus return from dialogs.
- Keep 44px touch targets, accessible unknown-value explanations, non-color status labels and reduced-motion behavior. Rings are redundant decoration beside meaningful numeric text.
- Preserve loading, empty, denied, stale-data, refresh failure and retained draft states. Failed/ongoing refresh must keep mutations blocked.

## Data/API/workflow invariants
- No backend endpoint, stored data, payment calculation, award validation, receipt acknowledgement or permission changes are expected.
- Render awarded figures from the existing vendor workspace; render receipt rows and receipt statistics from the payment-check API. Never build financial summaries from a filtered/paginated receipt page.
- Use stable project/order/issued-line IDs; never group by names. Preserve source digest, revision, milestone, idempotency and precise request payloads.
- Preserve Client routing for PMC, Lisno Finance routing for non-PMC, Procurement visibility and Finance authorization/retention/reservation controls.
- Preserve query identity, invalidations, stale-dialog checks and proof/evidence access. No hardcoded financial content, guessed payment dates or fake completeness.

## Non-goals
No changes to other vendor sections, Client/Finance/Procurement styling, business rules, data repair, backend restart/deployment, dependencies, migrations, commits or live payments. The earlier suspected stale runtime is a separate operational issue; this redesign must not hide it through fabricated frontend fallbacks.

## Risks and mitigation
- New project totals/rings could imply false completeness: require complete matching order metrics and suppress unreliable percentages.
- Reference receipt rows could be confused with work-order totals: retain separate authoritative data sources and explicit column labels.
- Compactness could regress through shared/global CSS: scope all styling to vendor payments, verify computed sizes against baseline and inspect sibling sections.
- Current worktree contains substantial prior changes: capture fresh per-target snapshots and dirty-path baseline before writers; preserve unrelated edits.

## Acceptance criteria
A1. Both payment subsections visually follow the reference's summary tiles, expansion header treatment, count/status badges, table styling and green/amber accents while retaining current font/spacing density.
A2. Four summary metrics and any rings use actual complete data; incomplete values remain explicit and no screenshot values/dates are copied.
A3. Top totals are cumulative across all projects, unaffected by expanded rows or receipt filters. Project headers summarize only their own orders. Every work order separately tracks awarded total, paid, balance and next payment; unequal multiple orders and repeated Main Line names retain exact request targets without cross-order netting.
A4. Existing request, acknowledgement, evidence, search/filter, pagination and stale-draft flows remain operational with unchanged authorization and payloads.
A5. View Details remains one line; desktop/tablet/mobile layouts and keyboard/touch interactions work without page overflow. Verify 1366, 768 and 390px, long labels and incomplete states.
A6. Focused rendered regression tests, frontend typecheck/build, visual inspection and diff hygiene pass. Backend tests are needed only if an unforeseen backend change is explicitly scoped and approved.

## Open decisions and next gate
No blocking product question. Interpret the supplied image as a styling reference and preserve the existing work-order/Main Line workflow, as requested. After approval, create the separate dependency-ordered task plan, then request execution mode. No code changes at this stage.
