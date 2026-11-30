# Shared Super Admin seat cutover

Use the existing Super Admin login and the staff invitation screen after cutover. The workspace has three seats total. Pending, unexpired Super Admin invitations reserve seats. Each person signs in separately.

Run this procedure on existing databases and after the first Super Admin is bootstrapped on a new database to install the collection validator.

## Database cutover

1. Take a restorable backup and record its reference. Record the users collection options and indexes, including any existing validator. Verify the backup restore on an isolated database.
2. Rehearse with the restored database. From `backend/`, set `MONGODB_URI` through the normal secret mechanism and `SUPER_ADMIN_DB` to the expected database name. Run `npm run migrate:shared-super-admins` for a read-only inventory. Resolve all conflicts. A compatible existing singleton is assigned a seat without changing its ID, password, sessions or history.
3. During an authorized maintenance window, stop application writers, background workers and maintenance processes. Run the dry run again against the exact target. Set `SUPER_ADMIN_DRY_RUN` to this run's digest, `SUPER_ADMIN_BACKUP_REF` to the verified backup reference and `SUPER_ADMIN_WRITERS_STOPPED=yes`.
4. Run `npm run migrate:shared-super-admins -- --apply`. It assigns missing seats, establishes a unique active-seat index, adds the seat validation rule and verifies both before dropping the legacy index. On interruption, keep writers stopped and repeat the dry run before resuming.
5. Verify the final inventory reports zero conflicts, zero missing seats, an active seat index and validation, and no legacy index. Deploy the compatible application and resume traffic. Verify that the original administrator can sign in and the invitation screen reports the expected seat availability before inviting anyone.

## Recovery

With writers stopped, review active and inactive Super Admin accounts and outstanding invitations. Legacy code supports only one Super Admin record, including inactive accounts. If additional accounts, pending Super Admin invites or shared role-owned tasks exist, keep the compatible application in place and reconcile explicitly before rollback. Preserve historical actors, business outcomes and recorded decisions.

For a rollback before any new activity, restore the recorded collection validator and legacy unique index while retaining the replacement constraint until the legacy index has been verified. Restore previous binaries only after verifying the exact original membership and pending work. If the cutover cannot be reconciled in place, use the verified backup under the normal recovery procedure.
