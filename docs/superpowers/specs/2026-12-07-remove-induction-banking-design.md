# Vendor induction: remove duplicate banking and show selected-vendor status

Status: specification approved; task plan approved; Mode A selected.

## Goal
Remove Banking Information from the vendor induction form because banking details are collected when adding/editing the vendor.
Show the selected bidding vendor's actual induction status in the project's Vendor induction expansion panel.

## Current behavior and evidence
- `backend/src/domain/vendor-induction-standard.ts` adds account holder, bank name, account number, confirmation, IFSC, branch, account type and bank proof to the standard questionnaire. Account and IFSC checks also run unconditionally.
- `vendor-induction.service.ts` snapshots questions into requests and validates submission against those snapshots. Removing only visible fields would leave existing requests blocked.
- `VendorProfileFields.tsx` and vendor profile tests establish separate bank-account collection in the vendor profile.
- `ProjectVendorInduction` currently reads issued orders from the lifecycle summary and renders generic instructions/directory navigation. It does not expose the selected bidding vendor or induction status. The comparison screen already tracks `selectedBidId` and receives induction readiness in award preview.

## Requirements and scope
1. Remove the complete Banking Information section, including bank-proof upload, from new and outstanding standard induction forms.
2. Remove corresponding submission requirements and account/IFSC validation from the standard induction flow. An already issued, valid induction link must work without banking answers after refresh.
3. Keep vendor-profile banking fields, saved values, permissions and payment behavior unchanged. Do not copy profile banking details into public induction responses.
4. Preserve submitted questionnaires, attachments, reviews and approved history. Do not rewrite historical banking evidence or require vendors to resubmit completed induction.
5. Preserve all other checklist fields, mandatory terms acceptance, Procurement verification and award gating. Procurement's existing banking-verification check may remain; banking is reviewed through the existing vendor profile, with no repeated collection.
6. In the bidding screen's Vendor induction expansion panel, show the currently selected vendor name, backend-provided induction status and direct induction link when authorized. Use the current selected bid; after a saved award exists, use its vendor when no transient selection is active. Changing selection must update the panel without showing another vendor's cached status.
7. Replace generic instructions as the primary panel content with this compact status row. If no vendor is selected, show a concise selection prompt. Handle loading, refresh and errors explicitly; never infer approval from vendor activation or show a failed lookup as approved.

## Approach and compatibility
Use one explicit standard-checklist banking-field exclusion for outstanding form projection and submission validation, and remove those fields from newly generated questionnaires. Preserve stored snapshots and historical read paths. Legacy custom questionnaires are outside this change. Existing submitted-request replay must continue to return its recorded result safely.
Reuse the existing induction status shape and selected-bid/award source. Connect selection to the project panel through the existing bidding composition with the smallest state change. Status reads must remain scoped by stable vendor/project IDs and existing authorization. No new vendor-selection workflow or approval step is introduced.

## Constraints, risks and verification
This is a backend/frontend validation change, not only a UI hide. Main risk: old request snapshots retaining required fields. Test both newly created and already-issued requests without banking answers, completed submission replay/history, required terms, and unchanged vendor-profile banking collection. Run focused induction tests and workspace typechecks; check the rendered form has no banking section and can submit otherwise valid answers.

No migration, live data mutation, service restart, new dependency, payment change or bank-data deletion is included. No unresolved product decisions.

## Acceptance criteria
- No Banking Information section or bank-proof input in active standard induction forms.
- Valid new/outstanding standard forms submit without banking data.
- Existing vendor-profile banking and completed induction history remain intact.
- Other induction validation and approval gates remain enforced.
- Selected bidding vendor name/status appears in the pictured panel before order issuance, with an authorized direct link; selecting another vendor, refreshing after review, and loading/error/no-selection states are verified in rendered tests.
