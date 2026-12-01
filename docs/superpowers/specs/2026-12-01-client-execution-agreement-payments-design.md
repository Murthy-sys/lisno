# Client Execution agreement and payments

The Client Execution panel currently shows vendor work and site completion reviews once execution is available. Finance already has an initial payment confirmation workflow. Add client-facing Work Progress, Agreement and Payments sections to Execution, with agreement and payment tasks available after the current design approval.

Show client-visible execution stages and progress from recorded project data. Keep agreement and payment status distinct from work progress. Clients can open the agreement for the approved scope and explicitly accept it. Record the exact agreement version, project, approved scope, actor and acceptance timestamp. Preserve prior acceptances in history. An agreement revision requiring acceptance follows the same explicit action.

After acceptance, show authorized Online and UPI payment instructions or a configured payment link. The proposed first release uses receipt submission and staff verification. It does not introduce a new payment gateway. Show amounts due and verified payments from the existing approved commercial records when available. Keep Lisno charges and separately payable vendor amounts clearly labelled.

Let clients submit the amount, method, payment date, transaction reference or UPI UTR, and a receipt. Show each submission and its status in transaction history, with secure access to the uploaded receipt. Record submissions as pending verification and credit the balance only once an authorized Finance or Super Admin confirms receipt through the existing financial records. Include rejection with a reason and resubmission history. Enforce project ownership, authenticated receipt access, file validation, amount validation and duplicate protection. Do not request banking credentials.

Existing execution and work-order release rules remain in force. The client payment sequence requires agreement acceptance. This specification does not make payment verification a new work-order release gate. Use an existing agreement document source if suitable. Otherwise confirm the document owner and approved template before enabling acceptance.

Verify approved and unapproved designs, agreement version changes, partial and duplicate payments, failed uploads, rejected and verified receipts, historical records, cross-project access and agreement/payment workflow on mobile. Reconcile balances with Finance and confirm the existing work progress and review actions remain accessible according to their current rules.
