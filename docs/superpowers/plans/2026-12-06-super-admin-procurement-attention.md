# Remove Procurement attention from the Super Admin Dashboard

Approved [specification](../specs/2026-12-06-super-admin-procurement-attention-design.md).

1. Update only the dashboard Overview composition in `frontend/src/features/admin/dashboard/SuperAdminDashboardPage.tsx`. Remove its inline `ProcurementAttention` mount and import while retaining `EstimateRevisionApprovals` on Overview.
2. Verify the rendered Overview has no Procurement attention region and still exposes Estimate revision approvals to an authorized Super Admin. Run the existing dashboard and Procurement notification inbox tests, then check `git diff --check`.

One owner handles the dashboard edit and the rendered assertion. The dashboard and inbox test files can run together after the edit.
