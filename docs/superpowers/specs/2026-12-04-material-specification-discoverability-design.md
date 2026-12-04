# Material specifications and Excel operations

## Goal

Make it easy to find, view and add specifications for a selected Material Type in Procurement → Material Configuration. Explain how the Excel operation column affects saved items before users apply a workbook.

## Current behavior

- Selecting a Material Type reveals a quiet **Manage specifications** action for Super Admin. The dialog mixes draft editing with collapsed version history, so the saved active fields are easy to overlook. The Main Line form can also hide specification inputs until a brand is selected.
- **Saved items → Details** displays saved specification values only when the item already has a pinned definition. An older item with no saved specification values provides no explanation there.
- Workbook instructions explain `add` and `update` inside a collapsed panel. After upload the preview labels rows **Add**, **Update** or **No change**, and applies the reviewed changes only after explicit confirmation.

## Requirements

- After a user selects a Material Type, show a clearly labelled **Material type specifications** section independently of brand selection. Show the active saved field names and distinguish a Super Admin draft awaiting activation from an active version. Handle loading, load failure and a type with no active specification.
- Show **Add specification** for Super Admin when a type has no saved draft or active version. For an existing version, make the action to open the specification manager clear. In the manager, label the first action **Add specification field**, show the saved active fields, and keep **Save draft** and **Activate** identifiable as separate steps. Keep retired versions available in history.
- In a saved item's Details, show the item’s saved values and pinned version where present. If it has no saved values, say so. Keep the type definition distinct from the values saved on each item.
- Put the workbook operation guidance next to the template and upload controls. Explain that `add` uses a blank ID, `update` uses an exported ID, and unchanged rows appear as **No change** in the preview. Keep row actions visible under **Operation** and retain explicit **Apply workbook changes** confirmation.

## Scope and constraints

Use the existing editor, permissions and request contracts. Workbook operations remain defined in Excel and reviewed in the UI. This change does not add an in-app operation editor, change import semantics, or populate older material items automatically. Draft visibility stays restricted to Super Admin. Saved item values keep their pinned definition when a newer definition is activated.

## Acceptance criteria

1. Super Admin can select a type with no specification, open **Add specification**, add a field, save the draft, activate it, and find the active field again after reopening that type.
2. A selected type shows active field names before a brand is selected. Procurement can read the active fields within its existing permissions. A saved item shows its own pinned values or an explicit empty state.
3. Workbook guidance is visible without expanding instructions. A mixed add, update and unchanged workbook shows the corresponding row labels before Apply, and unchanged items are skipped.
4. Verify focused editor and workbook tests, keyboard access and narrow layout. Preserve the Material Configuration enablement flag and existing operation guards.

The workbook question is interpreted as a request to clarify how existing Excel operations appear in the UI. There are no open product decisions under that scope.
