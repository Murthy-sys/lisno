# Client payment receipts in Execution

Approved specification in [Client payment receipts in Execution](../specs/2026-12-04-execution-client-payment-receipts-design.md).

1. **Backend receipt eligibility and balance.** Trace the current signed-off source, optional agreement evidence, approved payable amount, and receipt projections. Allow checkbox-signed projects to submit receipts without an agreement. Preserve historical evidence and existing source, file, duplicate, and over-balance checks. Keep the verified receipt as the single source of credit across views and retain existing Finance verification and audit. Cover pending, verified, rejected, and duplicate attempts across two distinct projects.
2. **Frontend Execution and staff views.** Simplify the Execution payment summary and receipt form, remove the missing-agreement blocker for the checkbox flow, and keep the transaction date and reference compact. Reuse private receipt previews and history for the Client, Super Admin project detail, and Finance project bucket. Refresh affected queries after submission and verification. Preserve role-specific actions and existing work-progress access.
3. **Integrated verification.** Test receipt visibility and access boundaries, preview, rejection, verified-only balance deduction, retries, and cross-project isolation. Run focused rendered frontend and isolated Mongo tests, both typechecks and builds, and git diff --check. The user controls application backend startup.

Backend and frontend owners can work in parallel after agreeing on eligibility and receipt response fields. The primary agent integrates the shared contract and checks the final result.
