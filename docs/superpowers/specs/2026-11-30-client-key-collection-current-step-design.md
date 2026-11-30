# Client key collection current step

The Client’s key collection card should answer what is happening now. ClientDesignerCard already receives the handoff phase and appointment timestamps, but also renders all four milestones in a connected list. The label “Keys collected” can appear as the current step while collection is still pending.

Use one plain-language status for the current phase. Reuse the existing explanatory text where it already identifies the current step. For a scheduled appointment awaiting collection, show “Awaiting key collection” with the existing due time. While awaiting assignment or scheduling, identify that pending action. Once the Designer has received the keys, show whether Client handover confirmation is needed. When collection is complete, show the completion message. Preserve existing unavailable-data and pre-approval behavior.

Scope this presentation change to the web Client handoff card. Remove its milestone list, markers and connectors, including their screen-reader text. Keep the relevant deadline, timer, blockers and permitted Client actions. Use the existing backend state and timestamps; the workflow, API, and staff tracker require no changes.

Verify each handoff phase and keyboard access to the existing actions. At desktop and phone widths, the scheduled example must show the pending collection and due time without suggesting the keys have been received. No open decisions.
