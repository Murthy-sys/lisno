# Material Configuration upload access

Status: Implemented and verified in Mode A.

## Goal
Allow active Procurement and Super Admin users to upload, preview and apply Material Configuration Excel workbooks, including new material names and other supported new material values.

## Current behavior and evidence
- Canonical route operations already authorize Procurement workbook preview/apply, using material-specific permissions. The frontend uses those permissions for the upload action.
- `backend/src/services/material-workbook-masters.ts` invokes `aiEstimatorKnowledgeActorGuard` when proposed masters include a new `material_name`, during preview and Apply.
- That guard requires an active Super Admin. The material-specific guard already admits active Procurement and Super Admin users and coordinates authorization mutations.
- Existing proposed-master regression coverage uses Super Admin. This leaves Procurement imports with new Material Names blocked despite workbook permissions.
- This identifies a concrete code-level blocker; the user's exact HTTP response has not been captured.

## Requirements and approach
1. Use the existing material-specific actor guard consistently for workbook proposed-master validation and creation, including Material Names.
2. Both authorized roles can preview and apply new material entries through Main Line and catalogue imports.
3. Retain persisted active-role validation, transaction coordination, audit actor identity, preview tokens, version checks and retry idempotency.
4. Preserve all material validation, hierarchy relationships, technical specifications and automatic add-ID behavior.
5. Keep other roles denied. Do not grant general Configuration administration or relax reference-pricing permissions.
6. Inspect any additional material-upload guards revealed by focused tests and fix only equivalent restrictions within this approved scope.

## Scope and non-goals
Backend material workbook authorization and focused regression tests; frontend permission alignment only if evidence shows a discrepancy. No visual redesign, unrelated role grants, schema/index migration, live imports, data changes or restarts. Preserve the dirty worktree.

## Acceptance criteria
- Procurement and Super Admin each preview/apply a workbook containing new Material Name, Category, Type, Brand and units successfully, with correctly linked saved materials.
- Main Line and catalogue import paths are covered.
- Preview creates no records; Apply attributes records/audit to the actual user; retry does not duplicate records.
- Inactive actors and unauthorized roles remain blocked, including a role changed between preview and Apply.
- Existing import, technical-field, automatic-ID and authorization tests remain passing.

## Data/API/UX impact
No request or response shape change. Existing upload buttons continue to use canonical permissions. Existing material-master creation behavior becomes reachable by authorized Procurement users. General Configuration endpoints retain their existing guards.

## Risks and verification
The helper writes shared material masters, so the authorization change must stay within Material Configuration. Use isolated replica-set tests with distinct role identities and both import entry points; run relevant authorization tests, backend typecheck/build and git diff --check. If frontend code changes, run focused rendered tests and frontend typecheck/build. No production or local user data mutation is part of verification.

## Assumptions and open decisions
The requested access includes creating supported new material values during import, consistent with the user's earlier requirements. No open product decision. Separate pending material-type index migration remains outside this task.
