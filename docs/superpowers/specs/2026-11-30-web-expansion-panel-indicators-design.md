# Web expansion panels

## Goal and scope

Across Lisno web roles, every header that expands an inline content panel shows one downward chevron when collapsed and one upward chevron when expanded. Each panel has a clearly visible, continuous border around its header and any expanded content. This includes nested panels and panels controlled by buttons.

## Current behavior

Purchase order approval sections draw plus and minus signs in `purchase-order-approvals.css`. Estimate revision disclosures style the native summary marker in `estimateRevisions.css`. Other features use buttons with expanded state. The procurement vendor picker also uses a summary element, so the HTML element alone cannot identify a panel.

## Requirements and constraints

- Use a shared visual treatment driven by the actual open or expanded state, including the initial render. Replace previous indicators so each header has one chevron.
- Use an existing theme border color with enough contrast to distinguish neighboring panels in both states. Preserve visible keyboard focus, accessible names, nested toggle behavior and existing header actions.
- Keep labels, totals and controls readable at phone and desktop widths. Preserve existing panel content and default open states.
- Scope the change to inline web panels. Dropdowns, menus, navigation controls, native mobile screens and backend contracts are outside scope.

## Acceptance and verification

Inventory native and button-controlled panels across features. Check for old markers and feature CSS overrides. Exercise opening and closing by pointer and keyboard, including a nested panel. Verify arrow direction, one visible border per panel and responsive layout in representative client and staff screens. Check that dropdown controls retain their existing presentation.

The primary risk is applying panel styles to unrelated disclosures. Identify panels by their component or explicit styling hook. No outstanding product decisions.
