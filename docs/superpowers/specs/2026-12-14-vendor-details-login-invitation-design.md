# Vendor details login invitation visibility

Date: 2026-12-14
Status: Awaiting specification approval

## Goal

Make the existing vendor login invitation readily accessible from vendor details, with an understandable status when sending is unavailable.

## Current behavior and evidence

- `frontend/src/features/procurement/VendorKpiStaffPage.tsx` still mounts `VendorLoginAccessPanel` inside the Overview branch, after activation, onboarding and vendor details. It is absent from the Induction tab.
- `VendorLoginAccessPanel.tsx` requires vendor-access read permission and actor identity. Send/resend renders only from backend `availableActions`, with manage permission. An empty action list removes the button entirely.
- `backend/src/services/vendor-login-access.ts` suppresses actions for existing accounts, unavailable vendors, invalid/conflicting contacts, pending delivery, cooldown and unavailable mail. The onboarding change added effective activation eligibility to this context.
- The specific user's vendor response has not been inspected; therefore no individual blocking cause is confirmed. The invitation feature was not deleted by the payment changes.

## Scope and proposed behavior

Reuse the existing panel/API. Put login access prominently below the vendor header, outside the Overview/Induction branch, so staff can find it on either tab without duplicate panels. Use explicit Send login invitation / Resend login invitation labels. For authorized managers without an existing active account, keep an unavailable action visible but disabled with a concise explanation derived from current server state. Existing account status should clearly say that login is already set up instead of offering another invitation.

Preserve permission-based nondisclosure. Read-only staff see permitted status without a send action. Loading, stale/error responses and mismatched vendor IDs must never enable sending. Pending/cooldown states explain when staff can refresh or retry. Onboarding-ineligible vendors must be told to complete required activation steps; do not bypass eligibility to make a button work.

## Constraints, invariants and non-goals

- Existing saved recipient, vendor ID, version checks, idempotency and scoped query invalidation remain authoritative.
- Preserve email preflight: unavailable delivery creates no invitation/token/audit/email writes.
- No new invitation endpoint, account binding rule, permissions, activation policy, or schema.
- No duplicate invitation for an existing account; no contact edits implicitly sent.
- No changes to payment, PMC, project invitations, or onboarding business rules.
- Do not send real invitations during implementation or verification.
- Preserve existing dirty work; capture target diffs before changes.

## Acceptance criteria and verification

1. Authorized Procurement/Super Admin can find login access on both vendor detail tabs.
2. Eligible saved vendors can send/resend through existing APIs, including before a work order where currently eligible.
3. Ineligible/contact-invalid/delivery-disabled/cooldown/pending states show truthful explanations; unavailable send does not silently vanish.
4. Existing active accounts show login-ready status without duplicate invitation action.
5. Unauthorized users cannot view or send protected access information.
6. Vendor switches, stale responses, contact editing and retries preserve current identity/version/deduplication behavior.
7. Focused vendor details/access interaction tests, typecheck/build, keyboard/mobile checks and diff hygiene pass. Existing shared/project consumers remain compatible.

## Risks and assumptions

A visibility change alone cannot fix an underlying vendor eligibility or mail configuration issue. Preserve these safeguards and surface the reason. Backend state remains the source of truth; avoid guessing a missing state. Reuse existing Lisno styling and avoid expanding the page with another form.

## Data/API and rollback

No persistence or API contract change expected. Rollback is limited to the panel placement, labels/status presentation and associated tests. Existing invitation audit/delivery records remain untouched.

## Open decisions

None for this bounded visibility fix. If investigation proves a separate backend defect, document evidence and scope before changing its eligibility behavior.
