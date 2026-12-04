# Client signoff agreement, payment receipt and Execution

## Current behavior and goal

Client design signoff currently uses a confirmation checkbox after design approval. The Client project has an Execution panel with a work-progress placeholder before operational release. The earlier Execution payment specification describes receipt verification and reconciliation. This change moves agreement acceptance and the initial receipt submission into Client design signoff, then shows progress and payment history in Execution.

## Client flow

1. After Client design approval, selecting the terms checkbox opens the approved Terms and Conditions PDF in an accessible dialog. Place the explicit acceptance statement and Save action below the viewer. Closing the dialog without saving leaves acceptance incomplete.
2. After saving, show a thumbnail and download action for the exact accepted PDF. Retain immutable acceptance evidence linked to the project, approved design and scope, PDF revision, Client identity and acceptance time. The Client, assigned Designer and Super Admin can download accepted versions through authenticated project-scoped access.
3. After agreement acceptance, show the payable balance, configured Online and UPI choices, amount paid, payment date, transaction reference and receipt upload. Use existing payment instructions and finance amounts. Record a successfully uploaded receipt and its metadata together, with retries and duplicate protection.
4. Enable Client design signoff once the current agreement is accepted and a valid receipt is submitted. Finance verification is a separate decision. After successful Client signoff, collapse Design flow and open Execution. Keep the existing Designer signoff and operational release checks. Work Progress shows the current stage, including any pending release, and recorded progress when available.
5. In Execution, show paid, pending verification and outstanding amounts and transaction history. A receipt pending verification counts as submitted evidence. Only verified payments credit the finance balance. Finance and Super Admin may view receipts and record verification or rejection. The Designer sees the client receipt submission status only, with wording that distinguishes receipt received from verified payment and excludes receipt images, amounts and transaction references.

## Sources and controls

Use an approved supplied PDF or a versioned PDF uploaded by Super Admin. The user is being asked which source to use. Do not substitute generated terms. Preserve previous accepted documents and existing signoffs. Bind new acceptance, pre-signoff payment evidence and signoff to current approved scope and verified project access. Handle changed agreements, rejected receipts, partial payments, concurrent actions and stale versions. Reuse authenticated storage, money in integer paise and the existing finance ledger where applicable. Exclude payment gateway integration and changes to work-order release rules.

## Acceptance

Verify approved and unapproved projects, closing the PDF without accepting, historical downloads after replacing the PDF, cross-project access, Designer receipt-data isolation, duplicate and partial submissions, rejected and verified receipts, paid and outstanding balance reconciliation, receipt-gated Client signoff, and the Design-to-Execution transition. Confirm the PDF source before plan approval. Existing signed-off projects retain access and do not need to sign again.
