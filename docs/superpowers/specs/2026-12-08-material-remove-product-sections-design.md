# Remove product sections from Material Configuration

Status: Implemented and verified under Mode A. Verification evidence is recorded in the task plan.

## Goal and scope
Remove the two product sections identified in the screenshots from the Material Configuration add/edit form, with no unrelated UI or functional changes.

## Current behavior and evidence
`frontend/src/features/ai-estimator-knowledge/KnowledgeMaterialModePanel.tsx` renders `MaterialProductFields` for selected brands and `MaterialTechnicalProductFields` inside Technical Specifications. It also renders disabled product fields before a brand is chosen.

`KnowledgeMaterialDetails.tsx` defines the first panel, titled “Product details for …”, containing available sizes, finishes, variants, product catalogue and product warranty. The technical product block contains Product Model, Product Code and Technical Datasheet, repeated per brand.

## Requirements
1. Remove all “Product details for …” expansion panels from the Material Configuration form.
2. Remove all per-brand technical product blocks: Product Model, Product Code and Technical Datasheet. Remove their pre-selection placeholders and the associated brand-selection hint too.
3. Retain the Technical Specifications expansion panel and its remaining 12 fields, including measurement units, colour, finish, material grade and material composition.
4. Retain brand selection and existing material add/edit/save behavior. Preserve already saved product data when another material field is edited; hiding controls must not clear stored values.

## Non-goals and impacts
This is a form-only change. No changes to Super Admin Configuration, Excel formats/import/export, backend contracts, attachment storage or existing saved records. No migration, new dependency or redesign.

## Assumptions and open decisions
The screenshots request removal of product controls from the form, not deletion of saved product information or removal of Excel compatibility. No additional decision is needed for this bounded change.

## Risks and acceptance criteria
- Both screenshot sections and pre-selection product placeholders are absent for new items and existing items with one or multiple brands.
- Remaining technical fields remain accessible in the existing themed expansion panel.
- Saving an unrelated edit preserves stored product fields and attachment references.
- Focused rendered regression tests cover absence and preservation; frontend typecheck/build and a focused visual check verify the result.
