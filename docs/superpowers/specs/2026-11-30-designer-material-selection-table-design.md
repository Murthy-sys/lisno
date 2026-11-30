# Designer material selection table

The Designer needs visible column headings to distinguish the material, its upload actions and its photos. MaterialSelectionDetail currently renders each configured material as a section with upload controls and previews together.

Under each Main Line, render a semantic table with three visible column headers in this order:

| Material type | Upload optional photos | Uploaded images |
| --- | --- | --- |
| Laminate | Upload Option 1 · Upload Option 2 | Option 1 thumbnail · Option 2 thumbnail |

Use one row per saved material item. Each upload button targets its own option on that row. Each uploaded image appears in the third column and opens the existing enlarged preview. Keep the existing send or status control within the row, without adding a fourth heading. Keep Add Main Line at the top right.

This request concerns presentation on the Designer screen. The existing publication rules, Client approval flow and API continue to apply. The main risk is attaching a thumbnail to the wrong row or slot when separating the controls from their previews. Verify two materials with distinct photos, keyboard preview operation, the three accessible column headers and readability on narrow screens. No open product decisions.
