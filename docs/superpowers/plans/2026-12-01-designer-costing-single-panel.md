# Simplify Designer Custom item price entry

[Approved specification](../specs/2026-12-01-designer-costing-single-panel-design.md)

1. In the Designer pricing workspace, use one panel with a project heading and the requested item price inputs. Remove the summary card and redundant progress, selling-rate summaries, and instructions. Use a divider for multiple items.
2. Label the entered price before GST and show that GST is added automatically. Reuse the existing Save price action and tax calculations. Preserve the existing component fields, decision history, request-change action, and actionable error and retry feedback.
3. Update focused frontend tests for the single panel, GST message, and save and blocked states. Run frontend typecheck and a rendered responsiveness check. Verify the existing saved-estimate GST assertion in focused backend coverage and run `git diff --check`.

The frontend slice owns the Designer pricing component, its styling, and tests. Backend tax behavior is verification only. In parallel mode the backend verification can run independently of frontend edits.
