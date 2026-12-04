# Client payment receipts in Execution

## Goal and evidence

Make Execution simple and let the Client report a payment by choosing its mode, entering the amount, and uploading a transaction screenshot. The current panel can hide the form behind an agreement gate, and the backend receipt transaction also checks agreement acceptance. The existing balance already deducts verified receipts only.

## Requirements

- Keep work progress compact. Show Total payable, Verified paid, and Outstanding together. Present one compact form with the configured payment mode dropdown, amount paid, screenshot upload, and submit. Keep the existing transaction reference and date in the form for matching and duplicate prevention. Use the existing transaction history for pending, verified, and rejected payments.
- Enable payment reporting for the linked Client after the current project is eligible for Execution payments, including a project signed off through the temporary checkbox flow. A missing agreement must not block that flow. Preserve existing project/source checks and historical evidence.
- Display the same uploaded screenshot and transaction status to the Client, Super Admin on project details, and Finance in the project financial bucket. Reuse private upload access and the current finance review actions. Preserve file validation, audit, authorization, and protection against duplicate credit.
- Derive outstanding from the current approved payable amount in paise minus verified payments. Pending or rejected receipts never reduce it. Finance verification refreshes all affected views. Keep the approved estimate total and receipt history intact.

## Acceptance

An eligible Client can submit a screenshot using the compact form without a missing-agreement blocker. The three authorized views can open the exact screenshot and see matching status. The outstanding amount stays the same after upload or rejection and decreases once after Finance verifies it. Repeat, stale, unauthorized, and over-balance attempts follow the existing guards. Verify across two projects and keep application backend startup under the user's control.
