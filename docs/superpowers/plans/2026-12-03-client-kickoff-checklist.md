# Client Kick off checklist implementation plan

[Approved specification](../specs/2026-12-03-client-kickoff-checklist-design.md)

1. **Define the contract.** Map the PDF fields, choices and validation into a canonical checklist definition. Trace the current Designer assignment, handoff timestamp and Client Kick off completion paths. Agree on versioned draft and sign-off responses before starting parallel work.
2. **Backend.** Save checklist drafts and record Designer sign-off against the current project and handoff. Bind the Client acknowledgement to the same signed version and existing Client Kick off prerequisites. Enforce role and project access, stale-version rejection and idempotent retries. Expose the minimum Client acknowledgement data and preserve legacy review and completed kickoff records. Keep route authorization and OpenAPI current.
3. **Frontend.** Build the five-section Designer form in the Client Kick off stage using Lisno theme colors and existing inputs. Add labelled attendee multiselects, dropdowns, radios, date fields and optional remarks. Show field errors, draft recovery and signed state. Render the Client acknowledgement after Designer sign-off and refresh workflow queries after saves.
4. **Integration and verification.** Check field coverage against both PDF pages. Run focused browser checks at desktop and mobile widths for keyboard use, dropdowns, conditional dates, draft reload and both sign-offs. Run backend authorization, stale-write and legacy regressions, replica-set coverage for transactional changes, frontend tests, typechecks, builds and git diff --check.

After the contract is agreed, backend and frontend implementation can proceed independently in their respective workspaces. The primary agent owns shared definitions, contract alignment and final verification.
