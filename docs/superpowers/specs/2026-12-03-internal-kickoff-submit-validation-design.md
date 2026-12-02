# Internal Kick off submission validation

The Designer can submit Internal Kick off with the meeting date and required handover acknowledgement once both Sales-to-Design acknowledgements are recorded. Remove the **Note** field from this action.

The reported “Upload the required supporting document” text comes from server-side proof validation. The current local source already declares this action without a file requirement, while the Designer form still renders a Note. The screenshot alone cannot establish which backend version served the request. Verify the normal HTTP submission path with a proofless request, including its request body parsing and authorization, and correct any remaining requirement specific to this action.

Keep historical notes and uploaded evidence readable. Limit the change to Designer Internal Kick off. Preserve proof and note requirements for other actions.

Acceptance requires a successful no-file submission with both acknowledgements, a blocked submission when required handoff evidence is missing, and no Note field in the Designer form. Verify that other actions still validate evidence where applicable.
