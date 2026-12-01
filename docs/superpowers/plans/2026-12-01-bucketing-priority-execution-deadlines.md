# Execution deadlines by bucketing priority

[Approved specification](../specs/2026-12-01-bucketing-priority-execution-deadlines-design.md)

1. Trace the saved Main Line priority, Project Execution entry and item enrollment, project timezone, actual completion timestamp and any existing working-day calendar. Establish the authoritative item identity and transition before writing deadline records.
2. The backend owner implements the P1, P2 and P3 targets, working-day calculation and transactional deadline snapshot. Calculate status from backend time and recorded completion. Handle retries, late additions and existing history consistently. Cover weekend and timezone boundaries, completion at the cutoff, concurrent enrollment and project isolation.
3. In parallel, the frontend owner traces the Configuration priority choices and Execution item views, then displays the working-day targets in Configuration and the recorded priority, deadline and completion status in Execution. Coordinate the response fields with the backend owner before integrating. Keep Procurement review ordering and inspection behavior within their existing flow.
4. The root owner verifies the integrated transition and reads. Test all three priorities, later Configuration changes, historical completions and late completion. Run focused frontend and backend tests, replica-set integration, typechecks, builds, desktop and mobile interaction checks, and git diff --check.
