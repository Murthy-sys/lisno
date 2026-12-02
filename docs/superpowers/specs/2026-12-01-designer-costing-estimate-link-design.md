# Link Designer costing requests to the saved estimate

## Evidence

The inbox can show Open costing for a current accepted assignment while withholding location, language and Main Lines. The detail projection requires the project ID captured when the request was created to match the estimate's current project ID exactly. The workspace action uses the active assignment and the estimate ID. A request created before project linking can therefore open the estimate but display old preview fields and omit the Main Lines and duration. An older API response can produce the same visible fallback, so reproduce the reported response shape locally before confirming the cause for this particular request.

## Proposed behavior

Resolve details through the saved estimate linked to the request. For an accepted request, require the active assignment to match the recipient and request and validate the current estimate, lead and project linkage. Allow the historical request's empty project ID when that same estimate subsequently gains a verified project link. Reject mismatched non-empty project IDs. Preserve existing pending-request scope and decision checks.

Use the saved lead and linked project location fields, skipping blanks, and read the preferred language from the saved lead. Keep English when it is the saved language. Display the included Main Line names and quantities from the saved estimate. If an older saved row lacks its name, investigate stable-ID lookup before using a fallback. Continue deriving duration through the approved before-GST pricing and timeline rules, including a tentative result when Custom pricing is pending and usable project value exists.

Keep the popup and full queue consistent. Preserve recipient authorization, request history, pricing rules and publication. No data backfill or external action is required.

## Acceptance

- An accepted request created before project linkage still shows current location, preferred language, Main Lines and duration once the same estimate is linked to a verified project.
- Same-project and pre-project requests continue to work. A different Designer, stale assignment or mismatched non-empty project ID cannot use the new projection.
- A blank project location falls back to persisted lead location or confirmed city. Missing data uses the existing unavailable states.
- Verify duration from saved priced lines and pending Custom scope, duplicate Main Line occurrences, and both Designer entry points with focused tests.
