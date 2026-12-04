# Remove Procurement attention from Projects

Remove the **Procurement attention** panel shown on **Procurement → Projects**. The Projects gallery, search and project links remain available.

`ProcurementWorkspace` currently renders `ProcurementAttention` above its project gallery. The notification bell provides the separate Procurement inbox and full alert history. Super Admin’s dashboard also uses the attention component.

Remove the panel from the Projects workspace only, including its unread count, refresh action and alert rows. Keep the shared component for Super Admin and keep alert delivery, read state and inbox navigation. This is a frontend presentation change with no data or API impact. No open product decisions.

Verify that a Procurement user with unread alerts can open Projects and use the gallery without seeing the panel, and that those alerts remain available in the notification bell.
