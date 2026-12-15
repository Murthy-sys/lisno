# Material Configuration deployment

Material Configuration is a standard feature in development and production. Normal application startup enables the material engine regardless of `NODE_ENV` or whether MongoDB uses a local or remote hostname. No Render environment variable or separate feature activation is required.

## Legacy environment setting

`MATERIAL_CONFIGURATION_WORKSPACE_ISOLATED` is obsolete. After deploying the updated application, neither `true` nor `false` affects Material Configuration availability. Existing deployments that explicitly set `false` will adopt the standard enabled behavior. The old variable may be removed from deployment settings, but removing it is not required for the updated application to work.

This change preserves the existing architecture: a database contains one Lisno workspace, and the material catalogue is workspace-wide. It does not add tenant identifiers or support independent workspaces sharing one database. Backend operation permissions continue to determine which users can read, export, preview or apply workbook changes.

## Deploy and verify

Deploy matching backend and frontend revisions through the deployment's established process. This applies both to Render Blueprint-managed services and manually configured services; neither requires a material-feature opt-in. Updating repository files alone does not update an already running service.

After deployment:

1. Confirm both services are running the intended revisions.
2. As an authorized user, inspect the response from `GET /api/v1/procurement/material-configuration/baskets`. Normal application composition provides the workbook service and reports `materialWorkbookEnabled: true`.
3. Open Procurement → Material Configuration and confirm the applicable Download template, Export saved items, Upload workbook and template-filter controls appear. Available actions still depend on the user's permissions.
4. Verify workbook download and preview using approved test data. Applying a workbook changes catalogue data and should follow the deployment's normal verification authorization. MongoDB transaction support remains required for workbook application.

The enabled engine also participates in material-demand and Procurement basket/enquiry behavior. Verify those workflows against the deployment's regression checks; do not treat toolbar visibility alone as complete rollout verification. Approved estimates and issued artifacts must retain their historical values.

## Rollback

Roll back to the prior application revision using the established deployment process if verification fails. The obsolete environment flag is no longer a rollback switch in the updated application. Restoring an older revision also restores that revision's interpretation of its environment settings, so retain the prior deployment configuration with the rollback record.

Do not delete or rewrite saved material records as part of rollback. This change requires no data migration or seed operation.

This document describes the rollout procedure; creating it does not deploy the application or change production settings or data.
