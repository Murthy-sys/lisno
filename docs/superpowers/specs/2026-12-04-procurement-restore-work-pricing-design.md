 # Restore Procurement Work pricing for saved Material revisions

## Cause

The change that added Material under Configuration also added a category check in `project-purchase-order-mode.service.ts`. Procurement selects the Main Line’s current saved revision, then rejects it immediately when its category is Material. That happens before it reads the Work settings. Restoring the Super Admin Configuration screen left this separate pricing check in place.

## Scope

Evaluate Work pricing from the same current saved Main Line revision using the existing Procurement rules, including for revisions saved under Material. Keep the saved draft first, otherwise the active revision. Use the current revision’s Work settings and stable Main Line ID. A genuinely missing or incompatible Work setup still shows its existing actionable blocker.

The change is limited to the category check in the Procurement Work pricing resolver and regression coverage. Keep the Super Admin Configuration screen, Material Configuration, revision categories, pricing calculations, mode choices and permissions as they are. Preserve the existing activation requirement for vendor dispatch, digest and version checks, approved estimate amounts, issued orders, and BOQ freshness. This calls for no migration or API shape change.

## Acceptance

- An eligible active Material revision and an eligible Material draft both give Procurement their saved Work pricing and the same preview and mode choices as Work revisions with equivalent settings.
- A Material draft with missing or incompatible Work settings remains blocked even when the older active revision has a valid rate. Material prices never substitute for Work pricing.
- Confirm the applicable draft or active revision, actual execution-mode preview and save, the draft activation gate, and unchanged approved source or historical amounts in focused replica-set tests. Check typecheck and repository hygiene.

The screenshot establishes the category rejection. The actual available rates for that line depend on the saved Work sections and existing validation. There are no open product decisions.
