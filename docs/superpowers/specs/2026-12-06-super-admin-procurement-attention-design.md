# Remove Procurement attention from the Super Admin Dashboard

Remove the inline **Procurement attention** list from **Super Admin → Dashboard → Overview**. The screenshot shows this list immediately above **Estimate revision approvals**. The dashboard currently renders both sections together.

This is a dashboard display change. Keep **Estimate revision approvals** on Overview and keep Procurement alerts accessible from the notification bell. The change requires no data or API updates. The main regression risk is removing the neighboring approval section along with the alerts.

Acceptance requires Overview to render without the inline Procurement attention list, the approvals section to remain visible to authorized Super Admins, and the notification bell to continue opening the Procurement inbox.
