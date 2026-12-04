# Panels inside Bidding & Awards

The Procurement **Bids & Vendor Appointments** tab currently renders **Vendor induction**, **Inspection schedule and visits**, and **Work updates** alongside the **Bidding & awards** expansion panel. Put the three panels inside **Bidding & awards**, below the existing basket content, in the order shown.

Keep each inner panel independently collapsible. Collapsing **Bidding & awards** hides all three. An existing inspection or work-update link opens the parent and reveals the linked content. This is a layout change in `LifecycleWorkspace.tsx` using the existing disclosure components and permissions.

Verify nesting, collapse behavior, and existing links with the focused lifecycle test. No open decisions.
