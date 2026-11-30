# Hide the empty Client selections panel

Material approvals already appear in the Material selections table. A separate design requirements panel shows “Selections requiring your approval” even when its successful response contains zero entries. It already omits entries linked to material selections.

On the Client screen, render the separate panel only when it has a Client-visible selection outside the material table or needs to communicate a loading, error or pending action state. A successful empty result should take up no space. Keep distinct design decisions available when present.

Verify empty, material-only and mixed results, and confirm the Material selections table still offers photo approval independently. Scope is Client presentation. Reuse the existing queries, permissions and decision records.
