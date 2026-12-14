# Reuse a deleted account email for a vendor invitation

Date: 2026-12-14
Status: Invitation sent; legacy email-index acceptance compatibility verified and locally reloaded

## Goal and authorized outcome

Allow the requested vendor to receive a login invitation at the email supplied in this conversation after its previous user account was deleted. Preserve the former identity and history. The user explicitly authorized sending this vendor invitation once the fix is verified. No authorization to restore the old account, transfer its privileges, delete history, or bypass mail checks.

## Current behavior and evidence

- Vendor login access is present in the supplied screenshot and reports blocked access; UI removal is not the immediate defect.
- Mongo and memory `deleteUser` soft-delete accounts, retaining email and emailNormalized.
- `findUserByEmail` includes deleted users. Vendor login context treats the old account as a conflicting email; invitation create/accept also reject existing emails.
- User schema globally enforces unique emailNormalized. Ignoring deleted users in a lookup alone cannot fix acceptance.
- Authentication already rejects deleted accounts. Preserve that behavior.
- The specific runtime account still needs read-only confirmation through an authenticated session. Do not claim the invitation was sent before observing delivery outcome.

## Recommended approach and tradeoff

Use invitation-scoped email reuse with transactional release of a deleted identity's login email reservation when the new invitation is accepted. Retain the old user ID, original contact information and historical references, archive the old normalized email explicitly, and use a deterministic unique non-deliverable internal identity key for its former login reservation. Never use that internal key as an email recipient or display address. The newly accepted invitation creates a different user ID and fresh credentials with only its explicit vendor membership.

This preserves the existing unique index and requires no bulk data migration. A partial unique-index migration is an alternative but would expand this task into live index rollout and rollback work unnecessarily. Do not restore or repurpose the deleted identity.

## Requirements and invariants

1. Invitation eligibility distinguishes deleted users from active or deactivated-but-not-deleted users. Only deleted identities permit this reuse.
2. Scope reuse to authorized invitation create/resend/accept; do not accidentally enable public signup, client project claiming, or arbitrary role conversion.
3. Account creation and release/archive of the old email reservation occur atomically under existing email coordination and Mongo transaction semantics. Recheck deletion and competing claims at acceptance. Memory implementation must match.
4. Preserve old user IDs, role history, assignments, approvals, payments, audit references and revocation state. Old passwords, sessions and reset tokens must not work for the new identity. Audit release/reuse under the proper actor without exposing secrets.
5. Preserve vendor binding, live-user conflicts, reserved demo restrictions, client ownership checks, cooldown, CAS, token expiry and invitation idempotency. Conflicting pending invitations must follow established revoke/supersede authority rather than silently changing roles.
6. Mail readiness preflight remains before any invitation/email write. Unavailable delivery must create no token, invitation, audit or email write. Never send from a read-only access refresh.
7. Login access refresh shows Send/Resend when eligible and a truthful reason otherwise. Reuse existing panel and endpoint. No unrelated placement redesign is needed for this confirmed issue.
8. After verification, use the authenticated existing invitation action for the specified vendor/address. Confirm saved vendor recipient and delivery outcome. No direct database shortcut, invented actor session or bypass of external-mail restrictions.

## Acceptance criteria and verification

- Deleted non-vendor account email: eligible vendor invitation can be created and accepted into a new vendor identity; old history remains intact.
- Existing active and inactive non-deleted users remain conflicts; unrelated vendor bindings and client claims remain protected.
- Previously deleted rows work without a bulk backfill; repeated deletion/reuse cycles are collision-free.
- Concurrent invitation acceptance/registration attempts yield at most one live account, with rollback preserving old records on failure.
- Old credentials/sessions/reset tokens remain invalid; new user receives no former role/access grants.
- Disabled, failed and successful mail paths, resend and duplicate retries preserve established semantics.
- Focused repository/auth/invitation/vendor-access tests, replica-set acceptance races, frontend access interactions, typecheck/build and diff hygiene. No real email in automated tests.

## Scope, risks and compatibility

Affected areas: repository contract and memory/Mongo implementations, invitation and vendor-access services, optional archival identity model fields, audit vocabulary, focused regression tests and minimal status presentation if needed. Authentication/email lookup consumers must be audited so archived data never becomes a deliverable address or grants access. Shared lookup semantics must not be weakened globally merely to fix one screen.

Primary risk: releasing an email without preserving unique identity or historical linkage. Address through transactionality, new IDs, explicit invitation authority and adversarial tests. No changes to finance, PMC, onboarding eligibility or approval workflows.

## Deployment, rollback and operational limits

No bulk migration or index change planned. Archival fields are additive. Accepted account identities must not be merged or overwritten during rollback; once reuse occurs, reverting identity handling needs a compatibility review. No seed, production deployment, commit or push authorized. The one requested vendor invitation is authorized; its execution requires an authenticated authorized operator and an available configured mailer.

## Open decisions

None for the requested behavior. Runtime blockers unrelated to the deleted email must be reported rather than bypassed. Specification and task plan approved; Mode A implementation completed.


## Acceptance compatibility correction

Runtime password submission exposed a supported legacy unique `{ email: 1 }` index in addition to `{ emailNormalized: 1 }`. Original actual-schema tests created only current schema indexes and missed this compatibility case. The failed acceptance transaction rolled back; the invitation remained pending/unexpired and old identity remained unchanged.

Keep both indexes. During the same authorized acceptance transaction, archive the original display email in internal `archivedEmail` as well as the original normalized email, and replace both persisted unique email keys with the non-deliverable archive key. Repository/public historical presentation continues returning the original email. Direct historical task/section-assignee, project-summary and invitation-inviter readers require the same archivedEmail fallback. No change to eligibility, user-visible contact history, invitation policy, index inventory or live migration authority. The existing pending invitation remains valid; do not automatically resend or accept on the user's behalf.

Regression evidence must include the actual legacy email_1 index, canonical-only indexes, transaction rollback, worker-send/public-inspect/accept E2E and original contact preservation in historical DTOs.
