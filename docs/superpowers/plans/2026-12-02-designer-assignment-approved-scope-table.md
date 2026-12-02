# Show approved scope as a table in Designer assignment requests

[Approved specification](../specs/2026-12-02-designer-assignment-approved-scope-table-design.md)

1. **Backend.** Add an optional room name to the safe approved-item response and stored preview. Use the saved row or its matching room ID in the approved snapshot. Extend legacy recovery to fill missing room details when the original approval can be verified. Preserve safe stored rows, captured workdays and blocked action state. Add replica-set coverage for repeated items in different rooms, Temporary items and blocked invitations with recoverable or unavailable details.
2. **Frontend.** Render a semantic Main Line, Room and Quantity table inside Approved scope. Show an explicit unavailable state when the request has no verified rows. Keep the five-row scroll threshold, keyboard access and assignment actions. Test the table headers and values, fallback, and scrolling.
3. **Verify.** Run focused backend and frontend tests, typechecks, desktop and mobile browser checks, and `git diff --check`.

Backend and frontend can proceed in parallel after agreeing the optional room field. No migration or deployment is in scope.
