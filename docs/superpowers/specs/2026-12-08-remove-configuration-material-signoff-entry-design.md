# Remove Material sign-off templates from Configuration

## Goal
Remove the Material sign-off templates button shown in Super Admin → Configuration.

## Current behavior and evidence
`frontend/src/features/ai-estimator-knowledge/KnowledgeBaseIndexPage.tsx` imports and renders `MaterialTemplateEditorButton` in the Configuration toolbar. This opens the template editor shown by the current entry point. The initial worktree is clean.

## Scope and requirements
- Remove this toolbar entry and its unused import from the Configuration page.
- Let the existing toolbar layout position its remaining actions normally, without an empty placeholder.
- Preserve Manage reusable values, Design & execution timelines, Main Basket requests, and other existing Configuration actions.

## Non-goals and invariants
No template deletion, backend/API or permission changes, handover workflow changes, or broader UI redesign. Existing saved templates and project checklist records remain intact.

## Assumptions and impacts
The request concerns the visible entry point in the supplied screenshot. It does not request deleting stored templates. This is a localized frontend change with no data migration or API impact.

## Risks
The template editor will no longer be reachable through this Configuration toolbar. Avoid changing other toolbar actions or project checklist screens.

## Acceptance criteria and verification
1. Super Admin Configuration no longer shows Material sign-off templates.
2. The remaining toolbar actions retain their current behavior and layout flow.
3. Frontend typecheck passes; a rendered Configuration toolbar check confirms the requested removal.
4. The final diff contains only the scoped entry-point removal and its working documents.

## Open decisions
None.
