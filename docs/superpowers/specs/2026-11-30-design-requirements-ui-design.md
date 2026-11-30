# Design requirements: clearer controls and visual hierarchy

Date: 2026-11-30
Status: Approved and implemented in Mode A on 2026-11-30. Verification evidence is recorded in the [task plan](../plans/2026-11-30-design-requirements-ui.md).
Scope: Small, localized frontend presentation change to the Design requirements section shown in the user's screenshot.

## Goal

Make actions immediately recognizable and make each requirement easier to scan. Give the Material selection action clear priority over the optional deferral action while retaining the existing workflow.

## Current behavior and evidence

- `frontend/src/features/workflow/ProjectDesignRequirementsPanel.tsx` renders “Open material selection” as an unstyled inline anchor. It resembles the surrounding text in the supplied screenshot.
- `project-design-requirements.css` gives statuses only font weight/size, and the blocker disclosure only cursor/padding styling. Neither has a clear visual boundary.
- Requirement details, navigation, and the decision-note form appear in a single broad vertical stack. The screenshot shows a full-width textarea and weak separation between informational and interactive content.
- The repository already provides Button/Field components, semantic surface/text/border tokens, and olive action colors. Extend those conventions with scoped styles.
- The panel and its test already contain the previous task's uncommitted Material-selection integration. Preserve those changes and all other worktree changes.

## Proposed presentation

1. **Section heading:** compact heading and short explanatory text, followed by a clearly bordered disclosure labelled “1 requirement needs attention” (plural grammar when appropriate). Its visible expand/collapse affordance and focus treatment make the control distinguishable from a paragraph.
2. **Requirement hierarchy:** category heading, then a structured item row with the Main Line name first, requirement description beneath, and an outlined status badge. Use explicit status text, not color alone.
3. **Primary navigation:** present “Open material selection” as a solid olive action with contrasting text, a visible boundary, and keyboard focus. Preserve native link semantics and the exact destination. Keep it near the item summary, before the secondary decision area.
4. **Decision area:** visually separate the note field and available actions using a warm neutral surface and border. Use a restrained field width and compact, resizable textarea rather than an oversized page-width form. Keep the existing label, required validation, recorded notes, and deferral explanation. Deferral remains an outlined secondary button; approval/completion retain primary treatment when provided by the backend.
5. **Density and typography:** reduce oversized gaps, distinguish headings/body/helper text, and reuse the existing font. Use warm neutral surfaces, crisp borders, and square corners within this section. No shadows, gradients, decorative icons, new fonts, or animation.
6. **Responsive behavior:** stack summary/status/actions naturally on small screens; wrap long labels and make controls comfortably tappable. Avoid horizontal scrolling at 390px and preserve readable form width on desktop.

## Requirements and invariants

- Backend `availableActions` remains authoritative. Styling never adds an approval, defer, reopen, or completion capability.
- Preserve Material-link navigation, note/checklist validation, mutation bodies, versions, idempotency, retries, query refresh, permission handling, and read-only states.
- Maintain visible loading/error/disabled states, semantic headings, accessible control names, and keyboard focus.
- Retain the blocker disclosure and checklist behavior. Present recorded decisions as information, separate from editable controls.
- Scope CSS to this section; do not change shared Button, Field, or Surface styling globally.

## Scope and non-goals

Expected affected files: `ProjectDesignRequirementsPanel.tsx`, `project-design-requirements.css`, and focused rendered tests where needed.

This change does not redesign the Material option editor, alter other Design sections, modify APIs/backend/data, change approval rules, install dependencies, or restart services.

## Assumptions and decisions

- “This section” means the Design requirements / Physical Selection Sheet panel in the screenshot.
- Existing olive/neutral product colors remain the visual direction.
- The decision form remains directly available; introducing a new modal or additional interaction step is unnecessary for this request.
- No unresolved product or data decision requires clarification.

## Risks

- The panel is reused for Client approval, critical checklists, PO approval, and stock checks. Ensure typography/layout changes work for those existing contents without altering behavior.
- Global design-screen styles may override link and button colors; verify the actual computed rendering, not only component markup.
- Preserve existing uncommitted work by reviewing the target diff before implementation.

## Acceptance and verification

1. The Material link is unmistakably an action, with readable contrast and visible focus; it still opens the correct item.
2. Item name, requirement type, status, supporting text, and decision controls have distinct visual roles.
3. Deferral and other permitted actions remain clearly labelled and operable. Missing notes/checklist points still produce the existing validation.
4. Read-only, loading, error, and disabled states remain legible and expose no new actions.
5. Desktop and 390px layouts have no clipped controls or page overflow; long labels wrap safely.
6. Run focused requirement/workflow rendered tests, frontend typecheck/build, desktop/mobile browser inspection with synthetic data, keyboard/focus checks, and `git diff --check`. Full backend/repository suites are unnecessary for this bounded presentation-only change.

No migration, rollback procedure, or API contract change is required; normal source reversion restores the presentation while preserving user data.
