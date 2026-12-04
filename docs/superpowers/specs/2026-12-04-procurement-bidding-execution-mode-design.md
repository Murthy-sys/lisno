# Procurement bidding by Execution Mode

Open the Bidding & Awards basket overview directly in its existing Execution Mode view. `ProcurementBasketWorkspace` currently defaults to Priority and offers a toggle between the two views. Remove the toggle and Priority view from bidding.

Keep the existing mode groups, basket links, and bidding and award actions. This is a frontend change scoped to the bidding basket overview. The separate Work updates section continues to use priority for inspection and progress workflows. The basket API and stored priorities retain their current contracts.

Accept when the mode groups appear without a click, the Priority option is absent, and opening or returning from a basket works through the existing links and controls. Keep the existing retry state if the mode groups are unavailable. Update affected UI expectations and run the focused basket tests and a rendered navigation check. No open decisions.
