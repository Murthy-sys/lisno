# Super Admin budget chart scale

## Goal and evidence
Show ₹10,000 steps on the Budget usage over time vertical axis. The screenshot shows ₹1 lakh steps because scaleFor in frontend/src/features/admin/dashboard/budgetChartOption.ts chooses an interval from the peak.

## Scope and constraints
Change only this chart's display. Use 1,000,000 paise per division, starting at zero and rounding the visible maximum up to the next inclusive division. Keep at least one division. Preserve both series, exact values, gaps, badges, date range and table. No API, ledger or financial calculation changes.

## Readability and acceptance
At ₹5,75,178 the full scale reaches ₹5,80,000 in 58 divisions. Provide vertical zoom with a full-range overview so users can read consecutive ₹0, ₹10K, ₹20K, ₹30K, ₹40K, ₹50K labels without overlap on desktop and mobile. Retain ₹10K grid spacing in overview with fewer printed labels where necessary. Bound rendering for unusually large ranges by using a readable zoom window. Verify zero, boundary and screenshot values, keyboard access, resize, and unchanged balances. Flat data stays flat.

## Assumption and open decisions
The request concerns axis spacing only. No outstanding data decisions.
