# PM scheduled inspection request fix

## Goal and evidence
Restore loading of Scheduled inspection in Project Manager > project > Quality.
The screenshot reports unrecognized query keys `client`, `queryKey`, and `signal`.
`PMScheduledInspection.tsx` passes `api.inspections` directly to `useLifecycleQuery`; that hook passes the loader directly as TanStack Query's queryFn. Query supplies its context argument, which the inspections API function treats as query parameters and serializes. Backend strict validation correctly rejects those keys.

## Scope and requirements
Invoke the PM inspections loader through a zero-argument closure so only intended inspection query parameters reach the API. Add a rendered regression that inspects the actual requested URL and rejects unexpected query parameters, proving the scheduled inspection and record action load.

## Non-goals and constraints
No backend validation relaxation, assignment changes, new menu, UI redesign or scheduling changes. Preserve existing dirty inspection work and permission/stale/error handling. No restart or live mutation.

## Acceptance and verification
- Initial load and retry/refetch send no TanStack context keys to the inspections endpoint.
- Valid API responses render next inspection and permitted record action in Quality.
- Focused frontend regression tests, typecheck and diff hygiene pass.

## Risks and impacts
Small localized frontend invocation defect; no data/API contract changes or migration. Existing tests returned successful fixtures regardless of query parameters and did not detect this integration error.

## Open decisions
None.
