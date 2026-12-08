# Highlight the item awaiting Client approval

When the Client opens a Designer Add/Edit estimate request, call out the requested item near the approval controls and highlight its row in the submitted estimate with **Added for approval** or **Edited for approval**. Include the item name and room so the Client can distinguish matching names in different rooms. Use a text label and a subtle row highlight that works on mobile and with assistive technology.

The Client screen currently compares the submitted quotation with the pre-design estimate. That comparison can include earlier approved changes. The current review round already links to the internally approved Add/Edit request, which records the exact saved item ID and change type.

- Use the request linked to the current pending Client review, matched to the same estimate, project, and publication version. Expose only the visible item ID and change type from that verified link. Older Edit requests without a stored change type use their existing Edit meaning.
- Match the highlight by saved item ID in the submitted snapshot. Excluded or internal-only items stay hidden. A missing or inconsistent link produces no highlight. Ordinary quotations and completed reviews use their existing presentation.
- Keep the full submitted estimate available and preserve the existing comparison, totals, and approval controls. The highlight is for the on-screen review and requires no change to stored quotations or PDFs.

Verify one Add and one Edit, two instances of the same named item in different rooms, an older change already approved by the Client, and a request for a hidden item. Confirm both Client entry points reach the same highlighting behavior.
