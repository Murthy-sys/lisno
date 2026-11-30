# Standalone frontend material contract build

[Approved specification](../specs/2026-11-30-frontend-material-contract-build-design.md)

1. **Reproduce the build failure.** The verification owner will copy the current source to a temporary directory outside the checkout, excluding dependencies, environment files, TypeScript caches and build outputs. Install frontend dependencies from its lockfile and run the configured production build. Record the first failing import. Keep this baseline isolated from subsequent edits.
2. **Repair the type boundary.** The contract owner will define the serializable material configuration and item types in the backend contracts layer and update the material fields in the Knowledge contract to use them. Keep the existing domain exports compatible for callers. Check that the public types and runtime schema outputs are mutually assignable, including item IDs, optional properties and lead-time literals. Preserve the existing request validation and wire format.
3. **Verify the integrated result.** Refresh the isolated source with the completed changes and run the frontend production build from a clean build cache. Acceptance requires TypeScript to pass and Vite to produce the bundle with only frontend dependencies installed. Run backend typecheck, backend build and the existing ai-estimator-knowledge-material replica-set test. Inspect the diff for unrelated changes and run git diff --check.

The reproduction and contract inspection can proceed in parallel. One owner edits the contract and domain files. After integration, frontend and backend checks can run independently. Local verification completes the plan.
