# Deleted-email vendor invitation implementation plan

Date: 2026-12-14
Status: Implemented and verified; authorized vendor invitation sent
Approved specification: [Deleted-email vendor invitation fix](../specs/2026-12-14-vendor-details-login-invitation-design.md)

## 1. Capture baseline and freeze the identity contract

Owner: primary. No behavior changes until task-plan approval and execution choice.

Capture initial dirty paths and target diffs, including existing invitation/access changes. Trace all consumers of User.emailNormalized, user mapping, authentication/reset/session lookup, invitation create/resend/public validation/acceptance, email coordination and vendor-bound user lookup. Identify an internal archive-key format that cannot be a valid recipient and preserves uniqueness across repeated reuse. Confirm how original normalized email is retained without leaking archival data into public user responses.

Freeze an invitation-specific repository operation for checking email claims and releasing a deleted claim inside acceptance. Keep ordinary registration/createUser and global findUserByEmail semantics unchanged unless the audit proves a narrowly necessary compatibility adjustment. Require explicit vendor invitation context, current deleted-account state, email coordination and transaction. No automatic privilege transfer.

Deliverable: documented method signatures, persisted archival fields, audit data, permitted call sites and failure semantics in this plan before parallel writers start. Match specification criteria 1–6.

## 2. Implement repository identity preservation

Owner: backend repository implementer. Exclusive ownership of backend/src/repositories/types.ts, memory.ts, mongo.ts, backend/src/models/User.ts and focused repository/model tests. Coordinate exact mapping/helper files during step 1; do not overlap service ownership.

Add minimal archival fields and invitation-scoped operations. Maintain the global unique email index. At acceptance only, atomically archive/release the deleted row's old login key while retaining original contact information, ID, deletion state, roles, historical references and revoked sessions. New user creation and invitation consumption remain in the same transaction. Existing active/deactivated non-deleted users remain conflicts. Handle previously deleted rows and repeated cycles without a backfill.

Align memory and Mongo behavior. Test rollback, CAS/state rechecks, collision resistance, repeat attempts and preservation of historical records. Do not change public signup eligibility or default createUser behavior.

## 3. Integrate invitation eligibility and acceptance

Owner: backend invitation implementer. Exclusive ownership of backend/src/services/user-invitation.service.ts, vendor-login-access.ts, narrowly required invitation helpers/audit vocabulary, and invitation/access service tests. Primary resolves shared files.

Use the scoped eligibility operation in vendor login context and vendor invitation create/resend/public availability/delivery revalidation paths. Preserve non-vendor invitation behavior. Reject real account conflicts and incompatible pending invitation authority using existing rules. At valid vendor acceptance, invoke transactional claim release before new user creation and audit linkage without credentials/tokens. Do not release the old claim merely on access refresh, invitation creation, or failed delivery.

Retain mail preflight, vendor binding, client-claim protections, demo restrictions, versions, expiration, cooldown and deduplication. Preserve old reset/session invalidation and ensure the newly created vendor gets only its invitation's privileges.

Verify memory tests plus replica-set create/accept races and rollback. Explicitly cover deleted former staff email, non-deleted inactive staff email, unrelated vendor binding, disabled/failed mail, replay and stale invitation versions.

## 4. Confirm vendor details behavior

Owner: primary or frontend implementer with exclusive ownership of VendorLoginAccessPanel.tsx, vendorAccessPresentation.tsx and focused vendor details/access tests only if changes are required.

Reuse the existing vendor details panel. Once backend eligibility permits sending, confirm Send/Resend appears and invokes the existing endpoint. Keep precise conflict/readiness status for blocked cases. Avoid the previously proposed placement redesign unless necessary for this fix. Test permissions, vendor switching, stale responses, retry identity and contact-edit state. Do not add another invitation endpoint or form.

## 5. Integrate and review

Owner: primary. Step 2 and step 3 may run in parallel only after the shared contract is frozen; integration tests follow both. Step 4 can progress independently with agreed DTO semantics. Keep one parent task in progress.

Mode A: native subagents with explicit ownership and instructions to preserve all other work. Run integrity_reviewer after writers finish, fix confirmed findings, then verification_runner on the integrated tree. Mode B: perform all stages inline, including equivalent integrity review. Never delegate overlapping edits or run final verification against active writers.

Review all archival-email consumers for accidental login/reset/recipient exposure. Verify old IDs/history remain unchanged, new IDs have no inherited permissions, uniqueness holds and authorization is enforced on backend operations.

## 6. Verification

Start with focused tests, then expand according to changed contracts:

- Backend: user-invitation-repository.test.ts, user-invitation-models.test.ts, user-invitations.test.ts, user-invitations-mongo.replica-set.test.ts, procurement-vendor-access.test.ts and procurement-vendor-access.replica-set.test.ts.
- Identity regressions: user-administration tests and replica-set counterpart; auth.test.ts, auth-session-revocation.test.ts, password-reset.test.ts and password-reset-mongo.replica-set.test.ts. Include ordinary registration conflict tests.
- Frontend: VendorLoginAccessPanel.test.tsx and VendorKpiWeb.test.tsx, plus any changed presentation consumers.
- Use `npm test -- <test paths>` in each workspace; both workspace `npm run typecheck` and `npm run build`; repository `git diff --check` and `git status --short`. No lint script exists.
- Render eligible and blocked access states, exercise keyboard interaction and mobile width if presentation changes. Synthetic mailers only in tests. Confirm no real emails or live identities are used by tests.

Report exact commands, outcomes, existing failures separately, skipped checks and temporary artifacts. No green claims for failing suites.

## 7. Send the explicitly requested invitation

Owner: primary, sequentially after verification. The user has authorized a login invitation for the vendor/address specified in conversation; no additional send approval is required for that exact target.

Use an authenticated existing authorized operator session. Read the saved vendor recipient and current access state to confirm the exact vendor/address, no live account conflict and mail availability. Submit the existing Send/Resend action once with current versions and idempotency. Observe queued/sent/failed outcome; distinguish provider acceptance from inbox receipt. If response is uncertain, inspect status before retrying and reuse command identity where applicable.

Do not fabricate a login, recover deleted credentials, bypass mail policy, mutate the database manually, or accept the invitation on the vendor's behalf. If the operator session is unavailable, request sign-in using a separate existing authorized account. Report the blocker precisely and retain completed implementation.

## Limits and rollback

No dependency/index changes, bulk migration, seed, deploy, commit or push planned. Existing account data is released only during valid invitation acceptance, not via a one-off repair. Before any archive key becomes persistent, verify original contact/history preservation and rollback behavior. Reverting code after an accepted reuse requires compatibility review; never merge identities to undo it.

## Approved Mode A execution record

Spec and plan approved; user selected A. Initial tracked baseline saved to `/tmp/lisno-email-reuse-initial.diff`, dirty paths to `/tmp/lisno-email-reuse-initial-status.txt`. Existing invitation UI is present and correctly follows server availableActions; targeted refresh regression coverage is sufficient, no placement redesign.

Frozen contract: `releaseDeletedUserEmailForVendorInvitation({ invitationId, expectedInvitationVersion, emailNormalized, releasedAt }): Promise<{ deletedUserId: string } | null>`. Caller transaction required. Repository verifies matching pending unexpired vendor invitation and deleted inactive non-vendor email claim. Archive original normalized email in internal `archivedEmailNormalized`, `emailReleasedAt`, `emailReleasedForInvitationId`; replace normalized login key with deterministic `deleted-user:<hex UTF8 user id>` (not an email). Preserve original email and historical ID, increment version/sessionVersion. No global lookup/createUser or vendor-binding semantic changes. Service validates token/authority/target before release and creates new vendor plus consumes invitation in the same transaction, with audit linkage.

An isolated synthetic replica-set probe confirmed same-transaction unique key release and reuse succeeds; formal actual User schema replica coverage is required. No live records were used. Repository owner: email_repository; service/audit owner: email_invitation; frontend regression owner: email_ui. Primary owns docs/integration/authorized real invitation, followed by independent integrity review and final verification.


## Implementation review

Repository implementation and service integration frozen. Independent integrity review found no confirmed defects: archived keys stay internal, original contact/history remain, vendor-only eligibility preserves active/inactive account conflicts, and acceptance creates a distinct user with no inherited access. UI source was already correct; three rendered regression cases cover refreshed eligibility and delivery failure.

Writer verification: actual User schema plus memory repository tests 24/24; service new memory/replica reuse cases all pass; frontend focused 38/38. Final integrated checks are recorded below when complete. Five existing vendor work/access recovery failures reproduced with exact names/messages in isolated reconstructed baseline (22 passing/5 failing baseline versus28 passing/5 failing current for that replica suite). No live worktree revert was used.

Operational preflight: authorized Procurement browser session is available. Read-only local checks confirmed matching saved vendor recipient, configured mail readiness, and a deleted inactive former non-vendor identity with no vendor binding. Running local backend is a non-watching no-seed supervisor and requires reload after verification. No email sent yet; no account data has been changed during diagnosis.


## Final verification and operational outcome

Integrated results: 450 backend tests passed, including all37 new backend regression cases;38 frontend tests passed. Both workspace typechecks/builds and repository diff hygiene passed. Broader backend suites retain21 reproduced baseline failures:5 vendor recovery/work-notification assertions,2 invitation-model role assertions and14 password-reset race timeouts. Current reset runs also emitted a post-timeout MongoNotConnectedError during teardown, which the baseline did not reproduce; these suites are not green. No new functional test failure was established.

Exact backend commands:

```sh
npm test -- tests/deleted-user-email-repository.replica-set.test.ts tests/user-invitation-repository.test.ts tests/user-invitation-models.test.ts tests/user-invitations.test.ts tests/procurement-vendor-access.test.ts tests/procurement-vendor-access.replica-set.test.ts
npm test -- tests/user-invitations-mongo.replica-set.test.ts tests/user-administration.test.ts tests/user-administration-mongo.replica-set.test.ts tests/auth.test.ts tests/auth-session-revocation.test.ts tests/password-reset.test.ts tests/password-reset-mongo.replica-set.test.ts --maxWorkers=1
npm test -- tests/password-reset-mongo.replica-set.test.ts --maxWorkers=1
npm run typecheck
npm run build
```

Frontend:

```sh
npm test -- src/features/procurement/VendorLoginAccessPanel.test.tsx src/features/procurement/VendorKpiWeb.test.tsx
npm run typecheck
npm run build
```

Repository: `git diff --check`, `git status --short`. Evidence logs `/tmp/lisno-email-reuse-final-{backend-focused,backend-identity,reset-isolated,frontend,backend-types,frontend-types,backend-build,frontend-build,diffcheck}.log`, status `/tmp/lisno-email-reuse-final-status.txt`; baseline logs `/tmp/lisno-email-{invitation-baseline,model-baseline,reset-baseline}-tests.log`. Isolated baseline copies removed. Full repository/OCR suites not run; no index/migration/dependency change. No lint script exists. Build outputs remain ignored in backend/dist, frontend/dist and TypeScript caches; existing frontend chunk-size and Mongoose deprecation warnings remain.

Runtime: gracefully reloaded the existing local no-seed backend/chat/OCR supervisor so source changes took effect. Used the user's authenticated Procurement browser session and existing vendor details Send invitation button, after confirming the saved recipient matched the explicitly requested address. One send action; status verified as setup_pending, invitation pending, delivery sent, failure null and blocked reason null at2026-12-14T17:33:43.102Z (23:03:43 IST). This confirms application/provider send status, not inbox receipt. No invitation was accepted on the vendor's behalf. Deleted identity remains deleted; archival release occurs only on valid vendor acceptance. Original historical identity and privileges were not modified manually.

No seed, backfill, bulk migration, production deployment, commit or push. The only intentional business action was the explicitly authorized vendor login invitation. Browser remains on vendor details and the local application remains running for testing. Owned temporary browser snapshots containing live directory data were removed after verification.


## Acceptance compatibility follow-up

User reported INVITATION_UNAVAILABLE on password submission. Read-only local inspection confirmed supported unique email_1 and emailNormalized_1 coexist, old deleted user remains unreleased, invitation pending/unexpired. No real acceptance/password was attempted by the agent.

Resume approved acceptance/historical-preservation scope. Repository owner adds archivedEmail and archives both persisted keys, retaining public mapped original contact; owns historical Mongo project summary and invitation inviter projections. Service owner adds E2E legacy index coverage. Primary owns project-workflow historical task/section email fallback and regression. Integrity reviewer audits raw UserModel consumers. No index changes or migrations; current link will be retained.

Service focused legacy/canonical E2E13/13 passed; parent historical task/section replica regression1/1 passed. Final repository tests, integrated verification and integrity review follow before local no-seed reload.


### Acceptance compatibility verification result

Independent integrity review cleared the follow-up. Final42/42 selected tests passed:26 repository (memory plus dual unique-index Mongo),13 service reuse/canonical+legacy E2E,3 historical display/assignment checks. Backend typecheck/build and git diff --check passed. Commands:

```sh
npm test -- tests/deleted-user-email-repository.replica-set.test.ts
npm test -- tests/procurement-vendor-access.replica-set.test.ts tests/procurement-vendor-access.test.ts -t 'Deleted staff email'
npm test -- tests/admin-projects-mongo.replica-set.test.ts tests/project-workflow-mongo.replica-set.test.ts -t 'preserves archived estimator|preserves archived contact email|preserves completed assignment history' --maxWorkers=1
npm run typecheck
npm run build
```

Logs `/tmp/lisno-email-reuse-final-legacy-{repository,service,history,types,build,diffcheck}.log` and status `.txt`. No frontend source changes, so prior frontend38/38 and build evidence remains applicable. Broader baseline failures were not rerun. No new dependencies or index changes; build generated ignored backend/dist.

Reloaded the existing local no-seed supervisor after verification; GET /api/v1/health returned200. The original invitation is retained; no new invitation sent and no actual password chosen or acceptance performed by the agent. User should refresh the existing email link and retry password setup. Runtime log `/tmp/lisno-email-legacy-local-runtime.log`; local app remains running for testing. No production deployment, manual identity mutation, migration, commit or push.
