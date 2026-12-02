# Designer material selection history

[Approved specification](../specs/2026-12-01-designer-material-history-layout-design.md)

1. Trace the Designer history disclosure, recorded round IDs, submission metadata, material snapshots and decision evidence. Identify shared revision IDs where available and preserve independent rounds.
2. The frontend owner builds compact revision cards ordered newest first, with recorded status and metadata, material and brand, thumbnails and the approved-option highlight. Reuse secure photo previews and eligible withdrawal controls. Add keyboard-accessible View details and stack rows on narrow screens. Scope the presentation to Designer history.
3. In parallel mode, the test owner covers legacy and per-material history, matching revision numbers on independent rounds, missing metadata, recorded brand and approval evidence, and preview and details interactions. The root owner reviews the integrated layout and verifies that current and Client views retain their existing behavior.
4. Run focused material and workflow tests, frontend typecheck, production build and git diff --check. Compare the desktop and mobile layouts with the reference using fixture photos and long names. Check keyboard focus and report any interactions verified only through fixtures.
