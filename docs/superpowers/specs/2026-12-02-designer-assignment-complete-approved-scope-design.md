# Show all approved items in Designer assignment requests

The popup renders all rows it receives. The backend explicitly drops Temporary items from the approved list. In the reported example, False Ceiling Lights and False Ceiling Painting in Royal Emulsion are both marked Temporary, leaving only POP false ceiling.

Include approved, included and client-visible Temporary items alongside Main Lines in the existing Approved scope panel. Preserve saved names, quantities, units, order and repeated occurrences. Label the count as approved items so it covers both kinds of rows. Keep the expansion and scroll behavior. Calculate the list only from the request's verified approved scope. Preserve existing recipient checks, workdays, prices, and assignment actions.

Existing invitations can already have a saved partial preview. Recover the full list on read when the original approved source can be verified. Keep the existing safe preview if the source cannot be verified. No migration or draft substitution.

Verify new and existing invitations for a mixed approved estimate, exclusions and recipient access, and the rendered item count and list. No deployment is part of this change.
