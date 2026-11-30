# Three Super Admins sharing one workspace

## Goal

Support up to three active Super Admins in Lisno, including the existing account. Each person signs in with their own credentials. All three see the same workspace records and can perform the same existing Super Admin actions, regardless of who created a record or which projects are assigned to them.

## Current behavior

The User model declares a unique partial index named `one_super_admin` on the role, including inactive accounts. The invitation role list excludes Super Admin. Configuration, invitation authority and other services independently check that exactly one Super Admin exists. Some workflows resolve one administrator as the recipient of an alert or fallback task. Changing only the index or role dropdown would leave existing administrators unable to use those workflows.

## Account lifecycle

- Use the existing staff invitation screen and acceptance flow. Any active Super Admin can invite another while capacity is available. Show the seat count and explain when all three seats are occupied or reserved.
- Reserve a seat for a pending invitation. Acceptance consumes that reservation, resend reuses it, and expiry or cancellation releases it. Enforce capacity transactionally across account provisioning, invitation acceptance and reactivation, including concurrent requests. Preserve delivery preflight and retry semantics.
- Preserve the existing Super Admin's credentials, ID, sessions and history. Follow existing account-management policies for other roles. Replacing the singleton account rule must preserve at least one active administrator even if two account changes race. All three seats have equal workspace authority.

## Access, ownership and notifications

- Authorize the actual signed-in, active Super Admin for each existing role operation. Review both list and detail queries, writes, exports, Configuration, procurement, finance and approvals for singleton assumptions and creator-specific filtering of shared records.
- Present the same projects, records, queues, settings and outcomes to all three. A change saved by one appears on the others' next read. Preserve version checks, record-level workflow prerequisites, personal Client decisions and existing permissions for every other role.
- Deliver role-wide alerts to each active Super Admin. A shared approval or fallback task has one business outcome. Completing it from one account updates the pending state for all. Personal notification read state, credentials, sessions and individual audit attribution stay tied to the signed-in person.
- Preserve historical actor and recipient IDs, including existing pending work. Audit each new action with the actual actor. Avoid selecting an arbitrary first administrator as the owner of shared work.

## Persistence and rollout

Replace the singleton index with a database-backed three-seat constraint and matching transactional reservation rules. Keep memory and Mongo behavior aligned. Inventory reads, writes, bootstrap and maintenance tools that assume exactly one administrator. Update invitation and user-management contracts, role pickers and authorization descriptions where affected.

Plan an idempotent migration with an index and account inventory, conflict report and dry run. Preserve a recovery path for the original account. Validate the replacement constraint before enabling additional accounts. A rollback to the singleton index requires reconciliation if more than one account already exists. Live database changes and sending real invitations require separate authorization.

## Acceptance

1. The existing Super Admin can invite two people through the normal UI. All three can independently sign in; a fourth reservation or activation is rejected even under concurrency.
2. With three distinct sessions and at least two projects, each sees the same shared records and can act on a record created by either peer. A stale concurrent edit produces the existing conflict response.
3. A shared approval completed by one administrator is visible to the other two and creates a single decision and downstream action. Role-wide alerts reach all active administrators; individual read state stays independent.
4. Disabled identities and other roles cannot gain Super Admin authority. Existing personal approvals, session invalidation and immutable audit history retain their protections.
5. Verify a database upgraded from the singleton index, pending invitation expiry and retry, seat replacement, last-admin protection, API authorization and the rendered invitation UI.

The working assumption is three total seats in the existing workspace. No further product decision is needed for this proposal.
