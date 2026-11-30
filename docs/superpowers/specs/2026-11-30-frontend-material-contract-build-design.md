# Restore the standalone frontend build

The frontend deployment must build with dependencies installed in the frontend workspace alone. Render runs npm ci and npm run build independently in each service directory.

## Failure and scope

The TypeScript log first fails while resolving Zod from the backend material domain module. The backend Knowledge contract imports material configuration and item types from that module. TypeScript follows those imports even though the browser only needs the types. A checkout with both workspaces installed can hide the failure. The implicit-any and key errors are consistent with losing Zod's inferred types.

## Repair

Define the serializable material configuration and item shapes in a dependency-free contract. Use those shapes in the Knowledge contract and verify that they match the backend schema output in both directions, including optional fields and allowed lead times. Keep runtime parsing and validation in the backend. Limit the change to the build boundary. Existing API payloads, persisted data, UI behavior and deployment commands must keep working.

## Verification

Build an isolated copy with the frontend dependencies and repository source but no backend dependencies. Confirm that the reported errors disappear and Vite produces the production bundle. Run backend typechecking and focused material schema tests with backend dependencies installed to catch contract drift. No migration or deployment is required to verify the fix locally.

The diagnosis assumes the failed job is the frontend service, consistent with the relative source path and the repository build configuration. No product decisions are open.
