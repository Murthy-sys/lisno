# Client Execution panel consistency and payment clarity

Status: approved and implemented; final review, tests, build and rendered checks passed.

## Goal

Make the contents of the Client project's Execution section use a consistent expansion-panel treatment matching the existing Estimation, Design flow and Execution hierarchy. Keep the section compact and show only necessary progress, payment amounts, actions and status information.

## Evidence and current behavior

- The supplied screenshot shows styled phase headers but plain bordered nested PMC and Non-PMC panels with leading chevrons, verbose empty-state copy and two simultaneous payment status messages.
- `clientWorkflow.css` styles phase triggers with a right-aligned chevron, a defined header surface, border and focus state. `ClientPaymentPanels.tsx` instead uses generic native disclosure classes; `clientPaymentPanels.css` supplies body spacing and another independent nested chevron treatment.
- `ClientMainLinePayments.tsx` uses a third disclosure style for Main Lines. It always renders Amount details and independently renders award-lock and unavailable-projection messages, so both can appear together.
- `SignoffPaymentPanel.tsx::PaymentBreakdown` repeats the Non-PMC approved amount under Amount details even when it is the same as the project total and there are no additional components.
- The two visible amounts in the screenshot are different measures: total payable to Lisno and remaining balance. They legitimately match when no verified payment has reduced the balance. Do not remove either requested measure or change its calculation.
- The screenshot's unavailable Main Line projection does not establish whether the running server lacks the new DTO or its source is unavailable. Inspect response/state handling during implementation; do not invent financial values or assume a specific server fault.

## Scope and non-goals

Scope: presentation and status handling inside Client Execution, including Work progress, direct-vendor PMC panels, Payments to Lisno and their nested Main Line/history/detail disclosures.

Preserve outer Estimation/Design/Execution behavior and existing unrelated screens. No changes to pricing, allocation, receipt processing, approval gates, permissions, backend contracts, historical attribution or milestone effects. No new dependencies, icons, gradients, shadows or animation. No live data changes or deployment.

## Requirements

1. Use a common scoped disclosure treatment inside Execution: consistent header surface and border, semibold title, right-aligned chevron, open-state separator, body inset and keyboard focus. Borrow the existing phase-panel visual language while retaining smaller nested headers and compact content; do not replicate large phase icons or large header heights at every level.
2. Present Work progress as a compact disclosure using the same treatment. Preserve its current status, progress values and actions. Keep it initially open to retain current progress visibility. Payments to Lisno remains initially open; Main Line panels retain their initially collapsed behavior. Keep existing PMC open/deep-link behavior when applicable.
3. Apply the same family of styles to PMC Main Lines/orders and Lisno Main Lines. Distinguish hierarchy through modest spacing and title size rather than different marker directions or decorative containers. Secondary history/amount disclosures remain lighter and compact but use the same chevron alignment and focus conventions.
4. Rename the collection panel **Payments to Lisno**. The old Non-PMC label is incomplete because this panel also collects PMC fees. Label direct vendor payments clearly as **PMC vendor payments**; retain necessary vendor approval actions within it.
5. Keep one top summary in Payments to Lisno: **Total to Lisno** and **Balance to Lisno**. These retain the approved recipient boundary and current backend values. Show pending verification only when nonzero. Do not hide a balance merely because it equals the total.
6. For an authoritative Non-PMC-only breakdown with no adjustments, remove the redundant Non-PMC amount and the otherwise empty Amount details disclosure. If mixed PMC/Non-PMC amounts, round-off or additional charges explain the total, retain a compact conditional breakdown with only those meaningful components. Do not repeat the project aggregate there. Preserve staff Finance breakdowns unchanged.
7. Keep Main Line total, paid, balance and next-payment values, source selection, receipt form and history from the previous approved change. Do not remove necessary financial labels, legacy-unallocated states or source-specific validation while simplifying the layout.
8. Do not show a large empty PMC workspace when loaded authoritative data confirms there is no PMC scope, no awards, no orders, no outstanding requests and no history. Use the actual scope/award source states, not a guessed zero amount. Preserve data fetching and any history, error, unavailable-source, loading or partial-permission recovery. A PMC deep link must still reveal an appropriate state instead of silently disappearing. If emptiness cannot be established safely, show one compact state rather than hide it.
9. Replace repeated generic instructions with concise conditional copy. Do not retain the long explanation about Non-PMC fees in an empty PMC panel; explain recipient distinctions only when relevant. Keep refresh controls available for actual error or stale-data recovery.
10. Consolidate the overlapping award-lock and projection-unavailable messages into one coherent status area. A normal valid pre-award state needs only the award-lock explanation. Missing or invalid data needs a concise explanation and working retry. Do not disguise a data error as a normal lock or enable submission on incomplete data. Preserve backend error text needed to resolve a rejected submission.
11. Use compact typography consistent with the recent Vendor-inspired work: nested headings around14px, content12–13px, project amounts18px, approximately6–10px internal spacing. Reuse existing tokens. Preserve coarse-pointer targets, accessible names, native disclosure semantics or equivalent ARIA, and keyboard focus.
12. Check the complete Client Execution subtree inside its real phase wrapper and loaded styles, not only the isolated Lisno payment component. At1366px,768px and390px verify header alignment, nested hierarchy, long titles, form layout and overflow.

## Assumptions and decisions

- The user asks for consistent nested expansion styling, not a redesign of the three outer phase headers. Reuse their header/chevron language in a compact nested variant.
- Total and balance are intentionally retained; the redundant representation to remove is the separate Non-PMC aggregate when it adds no information.
- Empty PMC presentation can be suppressed only with trustworthy loaded absence evidence. Existing payment/award records must stay discoverable even when current estimate scope is empty or unavailable.
- This change is frontend-only unless investigation identifies a genuine backend defect. Any material backend behavior change requires revising the specification before proceeding.

## Risks and mitigations

- Broad CSS selectors could restyle Estimation, Design or staff screens: scope new rules under the Client Execution subtree and use explicit component classes.
- Hiding PMC from incomplete responses could conceal money or actions: test authoritative empty, history-only, partial failure, denied access and deep-link states separately.
- Simplifying duplicate amounts could erase legitimate recipient or round-off distinctions: render a conditional breakdown based on authoritative components, not amount equality alone.
- Simplifying status copy could mask missing DTOs: keep controls locked and provide retry without fabricating Main Line values.
- Refactoring disclosure markup could break keyboard navigation or lose draft state: preserve content mounting/draft guards where required, focus behavior and link targets.

## Acceptance criteria

- Work progress and all applicable payment panels inside Execution share consistent compact header and chevron styling; outer phase screens remain unchanged.
- A Non-PMC-only project has one total/balance summary and no duplicate Non-PMC aggregate or empty Amount details disclosure.
- Mixed payment components and adjustments remain understandable and financially unchanged; Main Line and receipt data remain accurate.
- A confirmed empty PMC workspace does not occupy a large panel. Existing PMC history, actions, recovery states and deep links remain accessible.
- Normal pre-award state shows a single explanation; missing data has one actionable recovery state and cannot enable payment.
- Desktop/tablet/mobile rendered tests exercise the complete Execution wrapper, keyboard controls, empty/partial/awarded/mixed/history/error states and long content without overflow.
- Focused Client/payment tests, frontend typecheck/build and diff hygiene pass. Preserve prior dirty work; no backend migration, commit or deployment.

## Likely affected areas

`ClientProject.tsx`, `ClientPaymentPanels.tsx`, `clientWorkflow.css`, `clientPaymentPanels.css`, `ClientMainLinePayments.tsx`, the Client-only breakdown usage in `SignoffPaymentPanel.tsx`, scoped payment CSS and relevant tests. Reuse established expansion components/styles rather than creating another competing visual system.

A separate dependency-ordered task plan follows specification approval.

See the [completed task plan](../plans/2026-12-10-execution-panel-consistency.md) for exact verification evidence and limitations.
