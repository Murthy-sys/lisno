# Open Designer custom costing in a popup

Source: [Approved specification](../specs/2026-12-01-designer-custom-costing-popup-design.md).

1. **Wire the header popup.** Own the costing header trigger, scoped popup state, and embedded costing queue in the Designer costing feature. Use the existing Dialog component, keep the count derived from the current inbox query, and close on explicit request or queue navigation. Check the role, permissions, actor identity, and action state.
2. **Remove the Dashboard embed.** Remove the always-visible costing section. Preserve the full costing queue, details, and history routes. Use compact styling and existing responsive Dialog behavior.
3. **Verify.** Cover the initially closed state, costing request actions and links, Escape and close, focus return, and scoped navigation. Run targeted tests, frontend typecheck/build, and `git diff --check`. Verify rendered desktop and mobile interactions. In Mode A, production UI and focused tests can proceed in parallel after agreeing on the trigger and dialog labels. Keep source and test ownership separate.
