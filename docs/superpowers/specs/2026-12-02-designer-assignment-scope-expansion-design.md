# Make approved scope expandable in Designer assignment requests

The assignment view currently renders the entire approved Main Line list inline. Move it into a collapsed-by-default **Approved scope** panel with a Main Line count and a down chevron when collapsed, up when expanded. Show every approved row with its saved quantity and unit, including repeat occurrences.

At five rows or fewer, let the list fit its content. Above five rows, constrain the list to roughly five rows of space and let users scroll inside the panel to reach the rest. Keep the expansion header and assignment actions outside the inner scroll area. Preserve the existing empty and legacy fallback states, keyboard access and mobile layout. This is a frontend presentation change using the existing approved scope response.

Widen only the Assignment requests popup to about 60% of the viewport on desktop, retaining a viewport-safe layout on narrow screens.

Verify the wider popup, expand and collapse, the five-row threshold, visibility of all rows through scrolling, and access to assignment actions on desktop and mobile.
