# Designer Upload Design redesign

[Approved specification](../specs/2026-12-03-designer-upload-design-redesign-design.md)

1. Capture the target diffs and locate the existing Designer upload styles, supported file rules and focused fixtures.
2. Update the Designer header in EstimateDesignUploads and its scoped styles. Use the existing palette and compact typography with no banner photograph.
3. Update the Designer presentation of RequiredLayoutUploads and its stylesheet. Render the saved option and visible phases, consolidate missing statuses, and give each allowed layout a responsive upload card with Browse and single-file drop. Keep the existing API calls, eligibility, file feedback and progress/error states. Agree on the variant prop first so the header and requirements work can proceed in parallel with independent files.
4. Integrate and test Option 1, Option 2, missing and pending statuses, browsing and dropping a file, permission gates and the non-Designer presentation. Run the focused DesignerDesignPlanTasksPage and EstimateDesignLayouts suites, frontend typecheck/build and git diff --check. Verify desktop and narrow views in an isolated browser when available, without starting the backend service.
