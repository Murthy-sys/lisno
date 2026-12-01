# Show approved scope and Design Workdays in Designer assignment requests

[Approved specification](../specs/2026-12-01-designer-assignment-scope-workdays-design.md)

1. **Confirm approved lineage.** Trace invitation creation and retrieval, including legacy invitations. Resolve only the invitation's verified approved estimate or supported historical equivalent. Confirm how to obtain each saved Main Line's name, quantity and unit, and the project or lead's location and language. Avoid replacing the approved scope with the editable estimate.
2. **Add the backend projection.** Extend the existing authorized Designer assignment response with approved Main Lines and Design Workdays. Reuse the configured Design matrix and established pre-GST valuation. Apply the 0% base, tentative 5%, next-column selection and 30% cap specifically to assignment requests. Provide a safe missing-data state and keep prices internal. Preserve recipient, request and approval identity checks.
3. **Update the Designer views.** Render the location, language, approved Main Lines and workdays using the shared assignment request presentation. Keep existing actions, keyboard behavior, and mobile layout. Once the response contract is agreed, frontend and backend implementation can run in parallel.
4. **Review and verify.** Cover approved versus draft isolation, repeated Main Lines, existing invitations, unauthorized recipients, location fallback, and the 0%, tentative 5%, intermediate, exact 20%, and capped 30% calculations. Run focused backend and frontend tests, typechecks, desktop and mobile popup verification, and `git diff --check`.

Backend ownership covers the data projection, calculation and backend tests. Frontend ownership covers the shared assignment view and related tests. No deployment or migration is in scope.
