# Show project details on Designer custom costing requests

## Goal

Give the invited Designer enough context to assess a costing request in the existing popup and full request queue. Show project location, preferred language, project duration in Designer working days, and the selected Main Lines with their names and quantities.

## Timeline calculation proposed for approval

- Read the saved Super Admin **Design & execution timelines** configuration. Use the Design workdays matrix and its configured project-value bands and percentage columns, including 25% and 30%. Use its existing defaults when the organization has no saved override.
- Use the saved estimate's known project value before GST. Include both vendor and Lisno portions for PMC lines where the recorded split provides them. Calculate the lookup number as **total project value ÷ total included Custom item value** and use the quotient directly. For example, ₹1,00,000 ÷ ₹5,000 = 20, which selects the 20% column. Use the first configured column at or above a non-exact positive result. Exactly zero Custom scope uses the 0% column without division.
- While a selected Custom item still needs costing, show a **Tentative** duration using the known project value and the 5% column. Recalculate when all required values are available. If there is no usable project value, the Custom value is unusable for division, or the project value or quotient exceeds the configured matrix, show duration as unavailable. Do not extrapolate.
- The first configured band is below ₹10,00,000. Using the pictured defaults, a ₹1,00,000 project with no Custom work takes 15 Designer working days. At the same project value with ₹5,000 in priced Custom items, the 20% column gives 21 Designer working days.

## Request details and scope

- Show **Location**, **Preferred language**, and **Project duration** beside the request status. Use authorized project and intake location data, with a fallback when the preferred project location is blank. Keep existing request actions.
- Show one row per selected Main Line occurrence, with only its recorded name and quantity. Use stable estimate and line identity. Keep estimate prices, customer contact information, and internal costing notes out of this request projection.
- Resolve the details on the backend from the current saved estimate and timeline configuration. Existing requests can use the same read path when their estimate and project still match. Use explicit unavailable states when authorized source data is missing. Keep costing approvals, recipient ownership, pricing, deadlines, and the Super Admin configuration screen behavior intact.

## Acceptance

Verify location fallback and preferred language, duplicated Main Line names across room occurrences, excluded item handling, no Custom scope, exact and between-column quotients, missing Custom costs, boundaries at ₹10 lakh and ₹25 lakh, out-of-range or invalid values, and a changed Super Admin matrix. Verify one Designer cannot inspect another Designer's scope. Verify the popup and queue display the same details with existing actions on desktop and mobile.
