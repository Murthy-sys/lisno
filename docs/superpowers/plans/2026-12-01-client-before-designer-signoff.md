# Client signoff before Designer signoff

[Approved specification](../specs/2026-12-01-client-before-designer-signoff-design.md)

1. Trace the authoritative Client design approval, current version and scope, Designer signoff and release checks. Establish the approval identity used by both signoffs and the compatibility rule for existing Designer signoffs.
2. The backend owner implements project-scoped reads and linked-Client signoff with immutable evidence, transactional version checks and idempotency. Enforce the matching Client signoff before new Designer signoff and retain historical release evidence. Update the authorization registry and API documentation.
3. The frontend owner adds the Client Design Flow action and recorded status, and shows Awaiting Client signoff in the Designer view. Frontend and backend may work in parallel after agreeing on the contract. Refresh both views through the existing query and workflow update paths.
4. Test an already approved design awaiting signoff, a previously signed design, a revised approval, stale submissions, concurrent retries and cross-project access. Verify Client signoff unlocks Designer signoff, which then permits release through existing rules. Run focused suites, replica-set tests, typechecks, builds, desktop and mobile browser checks, and git diff --check.
