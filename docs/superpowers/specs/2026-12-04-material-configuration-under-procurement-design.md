# Material Configuration under Procurement

Super Admin’s **Procurement → Material Configuration** should match the Procurement role’s editor in layout, controls, and save behavior. Keep the original Main Line workspace in Configuration and its direct link to the standalone editor.

## Current behavior

Both role routes render `ProcurementMaterialConfigurationPage`. Super Admin’s branch uses the Configuration data source and enables editing only when a draft already exists. That branch shows pricing and gives the instruction to create a draft in Configuration. The Procurement branch uses the Procurement source with the same form and table in material-only mode. Its existing save service creates a draft from an eligible active revision and applies the material change in the same transaction.

## Requested behavior

- Use the Procurement editor and material-only API for both routes. Share the form, saved items table, add/edit/remove actions, and option pickers. The shared editor omits price fields. Saved prices remain stored and are preserved by the existing Procurement update logic for retained items.
- Make an eligible active-only Main Line editable in place. Use the latest draft when present. On the first successful save from an eligible active-only line, let the existing service create the draft and apply the change together. Keep archived lines read-only and continue to enforce authorization on the server.
- Keep both catalogue entry points, the Super Admin Main Line deep link, and the unsaved-change and conflict flows. Keep Main Line Work configuration and revision actions as they are.

## Scope and verification

Reuse the existing draft-on-save service and aggregate version checks to protect active history and concurrent saves. Preserve stable IDs, saved categories, prices, approval history, and issued artifacts. If the material detail response needs archived status for the UI, expose only that status through the existing scoped response. No schema or data migration is required.

Verify Super Admin and Procurement see the same controls and can save against an active-only Main Line without first visiting Configuration. Verify subsequent edits target the returned draft, existing drafts are reused, and archived and unauthorized cases are read-only. Verify keyboard and mobile interaction, deep linking, unsaved-change handling, and the existing server checks for draft creation and stored price preservation.
