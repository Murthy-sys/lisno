# Show the approved estimate as a table in Designer assignment requests

The screenshot shows the legacy count fallback. The request is blocked because its project or quotation source changed. The backend can recover old request details from a pinned approved round when its identity and digest can be verified. Without verified row details, the frontend currently shows aggregate counts.

Render a table inside Approved scope with **Main Line**, **Room**, and **Quantity** columns. Use approved item names, saved rooms, and quantities with units. Include Temporary items and repeat occurrences. Keep internal scrolling above five rows and preserve assignment actions outside the scroll area.

Extend the safe approved preview with the saved room name. Resolve legacy room names only from matching room IDs in the verified approved snapshot. For existing requests, including blocked ones, recover rows from the pinned approval when available and verified, without making the request actionable. Keep any securely stored rows if recovery fails and show unavailable for missing rooms. If no verified rows exist, explain that item details are unavailable instead of showing counts as if they were rows. Do not pull in a newer draft or disclose pricing. No deployment or data migration is in scope.

Verify new and legacy previews, blocked requests with recoverable and unrecoverable source, duplicate items in different rooms, table accessibility, and scrolling.
