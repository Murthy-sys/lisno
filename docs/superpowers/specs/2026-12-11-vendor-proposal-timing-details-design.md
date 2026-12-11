# Hide internal timing details from vendor proposals

Status: corrected specification approved; Mode A implementation and verification complete. Supersedes the earlier proposal to display priority and execution deadline.

## Goal
Remove Priority and Project execution deadline from the vendor proposal side panel. Preserve the compact existing layout and all backend scheduling rules.

## Current behavior and evidence
`frontend/src/features/execution/ExecutionScheduleFields.tsx::ExecutionTimingSummary` currently renders Priority, Project execution deadline, Project commitment and Latest permitted completion. This component is shared with Project Manager schedule review. The screenshot shows missing internal timing fields and a verbose warning above the vendor checklist.

## Scope and requirements
- Hide the Priority classification, priority due date and Project execution deadline in the vendor proposal presentation.
- Keep Project commitment and Latest permitted completion, where available, as useful scheduling guidance. Keep proposed start/completion dates, checklist and reason fields unchanged.
- Hide the derived project execution-days explanatory suffix in the vendor presentation so it does not reintroduce the removed internal calculation detail.
- When internal timing is missing, retain the blocked submission state and show a concise vendor-facing message: “Scheduling is pending Project Manager review.” Do not expose internal priority or execution-timeline setup instructions in this warning.
- Preserve internal timing information for Project Manager review; use an explicit presentation context rather than changing the shared component globally.
- Preserve fonts, spacing and existing responsive layout. Do not add replacement panels.

## Invariants and non-goals
P1/P2/P3 limits of 2/4/7 working days, saved project deadlines, working-day calculation, date constraints, checklist validation and Project Manager approval remain authoritative and unchanged. This is a presentation-only change, not removal of backend enforcement or API data. No backend, persistence, payment, permissions, configuration or historical recovery changes. No live data mutations, migrations, deployment or restart.

## Acceptance criteria
1. Vendor acknowledgement and schedule-proposal panels do not render Priority or Project execution deadline, including their values and internal setup warning text.
2. Available Project commitment and Latest permitted completion remain visible. Date controls and checklist behavior remain unchanged.
3. A missing timing baseline still blocks vendor submission with the concise review message; hidden fields cannot bypass validation.
4. Project Manager schedule review retains its existing timing details and actionable diagnostics.
5. Desktop/mobile and accessible rendered checks confirm no empty layout gaps and no removed internal values in the vendor presentation.

## Implementation boundary and verification
Likely affected areas are ExecutionScheduleFields, its vendor/manager callers and focused rendered tests. Inspect all callers before selecting a presentation flag; preserve unrelated dirty changes. Run focused execution UI tests, frontend typecheck/build, rendered vendor-versus-manager checks and git diff --check. No dependency changes expected.

## Risks, assumptions and open decisions
The user's correction applies to vendor-facing presentation. Internal roles still need timing details for review. The correction names two fields, so Project commitment and Latest permitted completion remain unless separately requested otherwise. The primary risk is accidentally hiding manager diagnostics in this shared component; role-context tests must cover it. No material open decision.
