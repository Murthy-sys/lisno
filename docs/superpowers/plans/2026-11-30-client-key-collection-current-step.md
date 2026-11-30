# Client key collection current step

[Approved specification](../specs/2026-11-30-client-key-collection-current-step-design.md)

1. **Update the Client card.** The UI owner edits `ClientDesignerCard.tsx` and its stylesheet. Remove the four milestones, their screen-reader prefixes and their dedicated styles. Use the existing handoff phase and timestamps to show the current step. A scheduled collection displays “Awaiting key collection” alongside the due time. Keep the existing controls, timer and blockers appropriate to each phase.
2. **Update the handoff tests.** The test owner edits `DesignerHandoff.test.tsx`. Replace expectations for milestone markers with assertions for the current status across assignment, scheduling, scheduled collection, receipt and completion. Cover pre-approval, unavailable data, and receipt with Client handover confirmation still pending. Assert that the milestone list is absent and scheduling and confirmation actions remain available when permitted. Steps 1 and 2 can run in parallel on separate files.
3. **Verify the combined change.** Run the focused handoff tests, frontend typecheck, build and diff check. Inspect the scheduled card at desktop and phone widths and exercise the available Client action by keyboard. Verify the due time is visible and the card only reports receipt once it is recorded.
