# Temporary checkbox-only Client signoff

## Goal and current behavior

After approval of the current renders, allow the linked Client to confirm and submit design signoff while agreement wording is pending. Today ClientDesignSignoffSection requires agreement acceptance and receipt evidence to enable submission, and signOffClientDesign enforces both inside its transaction.

## Requirements

- Show one confirmation checkbox and the existing Sign off on design button when the Client is eligible to sign off. Enable submission after confirmation. Keep the result, loading, failure, and stale-version feedback.
- During the temporary checkbox-only flow, a missing agreement PDF or receipt does not block this design signoff. Keep payment and agreement records and other payment requirements intact. Preserve historical agreement and receipt references and never create evidence for a checkbox-only signoff.
- Keep current-render approval, Client authorization, version and digest checks, idempotency, audit, and downstream Designer signoff order. Use the existing signoff record, with evidence references optional for a new checkbox-only signoff.
- Retain the PDF generation and acceptance implementation for a later change with approved agreement wording. Super Admin Supporting Documents continues to show recorded documents associated with prior signoffs.

## Acceptance

An eligible Client can complete signoff with confirmation and without PDF or receipt evidence. An unchecked submission, wrong Client, stale design, or pending render cannot sign off. A retry returns the recorded result and historical signed agreements remain accessible. Verify UI and transaction tests. The user controls application backend startup.
