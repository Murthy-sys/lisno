# Internal Kick off submission validation

[Approved specification](../specs/2026-12-03-internal-kickoff-submit-validation-design.md)

1. **Backend and HTTP verification.** Trace the Designer action through route parsing, proof validation, and workflow execution. Test a JSON request with both handoff acknowledgements and no attachment through the actual action route, plus rejection when acknowledgements are missing. Fix any action-specific proof validation reproduced locally. Retain proof validation for other actions.
2. **Frontend.** Remove the Note field from Designer Internal Kick off. Verify the form submits the existing meeting and acknowledgement inputs without a file or user-entered note. Preserve historical notes and other action forms.
3. **Integrate.** Run the focused frontend and backend regressions, typechecks, and git diff --check. Check the rendered Designer form. Report whether the reported attachment error reproduced on current local code and identify any environment verification still needed.

Backend HTTP verification and frontend work can run in parallel using their existing action contract. Each slice owns its own files and tests.
