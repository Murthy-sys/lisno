# Configuration: Material and Work

Date: 2026-11-29
Status: Approved. Implementation and verification recorded in the linked task plan.

## Goal and scope

Add Material / Work radio buttons to each Super Admin Configuration item editor. Work retains the existing Overview, Mode and other sections and their current behavior. Material displays a dedicated Mode form using the same visual language and save experience as existing Mode.

Limit changes to Configuration backend/frontend, their contracts and focused tests. No new Estimation, Procurement, Designer, Client, mobile, inventory, notification or payment workflow. Material prices and inspection/check settings are configuration data only in this task; they do not automatically become estimate prices, procurement tasks or stock integrations.

## Current evidence

- `frontend/src/features/ai-estimator-knowledge/KnowledgeItemWorkspacePage.tsx` owns the item workspace; `KnowledgeSectionNavigation.tsx` already supports radio-style navigation.
- `KnowledgeModePanel.tsx` edits the existing advanced/pricing sections with draft state, version conflict handling and pending changes. Preserve that Work path.
- `knowledgeWorkspaceSections.ts` defines existing Overview/Mode and tier navigation. Material needs separate conditional presentation rather than changing the Work section definitions globally.
- Backend `AiEstimatorKnowledgeMainLine`, `AiEstimatorKnowledgeRevision` and `AiEstimatorKnowledgeSection` provide stable identity, draft/active lifecycle and strict saved-section validation.
- `ai-estimator-knowledge-validation.ts` explicitly allowlists section fields. New Material inputs require backend schemas and persistence; browser-only state is insufficient.
- Existing pricing sections have named brand choices. Reuse relevant saved brand options without modifying existing Work specification/brand associations. No existing complete Material form was found in the inspected paths.

## Product behavior

1. Place a labelled Material / Work radio group above the item's section navigation. Existing records without a category behave as Work. The category is persisted per item configuration revision, not a global filter or temporary browser preference.
2. Work selection renders existing navigation, fields, validation, pricing, calculations and activation behavior unchanged.
3. Material selection shows a Mode tab containing the fields below. Keep common item identity and save controls available. Work-specific sections are hidden in the Material view.
4. Switching views must retain both branches' saved data and protect unsaved edits using the established save/discard behavior. Changing category must not delete Work configuration, replace rates or mutate active historical revisions.

| Field | Control and saved meaning |
| --- | --- |
| Description | Multiline text |
| Brand | Dropdown of saved brand choices with stable identifiers; explicit empty/loading/error states |
| Pack size | Editable dropdown accepting arbitrary nonempty text, including numbers, letters, spaces and units; examples `20 kg`, `Box of 12`, `Loose`. Reuse saved choices and retain newly entered values after save/reload |
| MOQ (minimum order quantity) | Positive whole-number quantity of selected packs |
| Physical verification before delivery | Explicit Yes / No choice |
| Physical verification after delivery | Explicit Yes / No choice |
| Lead time | Radio options exactly `<1 day`, `<3 days`, `<7 days`, `15 days`; persist distinct enum values |
| Check stock before ordering | Yes / No requirement setting, not live stock status or an automated stock lookup |
| Type of material | Single-select dropdown containing an accessible Add item action; adding a label saves a reusable option and selects it |
| Price | INR input next to material type; proposed basis is price per selected pack, before GST, stored as integer paise |

One material type and one price belong to the saved Material configuration. Multiple price variants, automatic margin/GST calculations and price lists are out of scope.

## Clarifications and proposed assumptions

- Confirmed by user: pack size can be any value. It must not be coerced into a number or constrained to fixed units. Normal nonempty text length/safety limits still apply.
- Confirmed by user: stock availability means requiring a check before ordering.
- Proposed for approval: Price is per selected pack before GST, and MOQ counts packs. The user's reply clarified pack-size flexibility, not the price basis; these are explicit specification assumptions, not confirmed prior answers.
- Proposed placement: category belongs to each Configuration item. No new global Configuration category screen is introduced.
- Reusable material-type and pack-size choices stay within Configuration. Avoid fabricated default brands/types. Provide an authorized inline entry path when a Material brand list is empty, following existing Configuration add-choice conventions.

## Backend and API boundaries

- Add an explicit `work | material` discriminator and a separate typed Material payload within the Configuration revision lifecycle. Do not overload the existing `main_line | temporary` item type or overwrite Work advanced/pricing payloads.
- Read absent discriminators as Work for compatibility. No bulk rewrite or seed is required. Save material values with stable item/revision IDs and expected versions; stale writes must produce the established conflict response.
- Validate fields server-side: bounded description/labels, supported enum values, explicit booleans, positive integral MOQ and nonnegative safe integer paise. UI must make rupee-to-paise conversion explicit and reject invalid currency precision.
- Preserve incomplete editable drafts through existing draft conventions; distinguish unset choices from No/zero. Apply Material-specific completeness checks without imposing Work-only required fields on Material or relaxing Work activation gates.
- Keep Material-only payloads out of Work rate projections. Do not allow a Material price to silently substitute for a Work rate. If existing external consumers cannot safely interpret a Material revision, keep it unavailable for downstream pricing rather than modifying those feature workflows in this scope.
- Material choice creation uses normalized duplicate detection and stable IDs. Concurrent equivalent adds return/select one reusable option. Pack-size text is persisted without numeric parsing. Existing saved references remain valid.
- Maintain Configuration operation authorization, audited actor identity, transaction/CAS behavior and response allowlisting. New endpoints, if necessary, must be registered in route-operation policy and OpenAPI. Only authorized Super Admin Configuration writes are in scope.
- Align frontend API types and invalidate affected Configuration detail/options queries after successful saves. No external API calls or new dependencies are expected.

## UI and failure states

Reuse Mode field spacing, labels, typography, controls, borders, section containers and save/conflict presentation. This is a simple form, not a new visual design system. Use semantic radio groups, accessible editable comboboxes and keyboard-operable Add item. On narrow screens fields stack without clipping text or controls.

Show option-load failures with retry, empty dropdown guidance and inline validation errors. Failed saves retain edits; successful saves survive reload. Do not show unsaved newly added choices as durable records. Changing item or role must clear stale local form data. Preserve focus through inline option creation.

## Acceptance criteria

1. Existing Configuration items default to Work and their Overview/Mode/tier flows and saves pass existing regression checks unchanged.
2. Selecting Material displays the requested Mode fields; selecting Work restores the existing form without deleting either branch's data.
3. Saving/reloading preserves category, description, brand, arbitrary pack-size text, MOQ, both verification flags, lead time, stock-check requirement, material type and exact paise price.
4. Material type can be added inside the dropdown, persisted, selected and reused; duplicate/concurrent labels do not create conflicting options.
5. Invalid enums, references, money, MOQ, unauthorized writes and stale versions fail safely. Unset fields are not silently interpreted as No or zero.
6. Material saves do not modify Work configuration, existing Work price projections, approved customer artifacts or other feature data. No downstream automation is added.
7. Material draft validation and availability are explicit; Work activation/completeness behavior remains unchanged.
8. Keyboard, mobile layout, loading/error/save/conflict states and accessible labels are verified using rendered tests and browser checks where available.
9. Focused Configuration backend/frontend regressions, applicable transaction tests, typechecks/builds and diff hygiene pass. Capture pre-edit target diffs because the worktree already contains extensive unrelated work.

## Risks and operations

The primary risks are category-switch data loss, Material data being interpreted as Work pricing, incorrect price units, stale draft overwrites and shared dropdown regressions. Test paired Work/Material records with unequal prices and separate identities/revisions. Preserve all immutable history and existing Work behavior.

No restart, migration, backfill, production mutation, commit, push or deployment is included. Any required change outside Configuration must be reported before expanding scope. Task planning follows approval of this specification.
