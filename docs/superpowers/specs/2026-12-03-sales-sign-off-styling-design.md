# Sales sign-off styling

## Goal and scope

Apply the reference styling throughout the Sales sign-off expansion panel in Estimation. The shared SalesDesignHandoff component currently renders each section as a heading and a uniform field grid. Add a Sales-only presentation for both the editable form and the acknowledged read-only view.

## Layout and controls

- Use compact bordered groups with warm neutral header bands, dark green headings, and clear field labels. Use existing Lisno typography and controls. Use decorative icons only where they help distinguish group headings.
- In Client persona, group Family & Members, Decision Makers, and Influencer & Channels. Give Pets, Communication Style, Client Nature, and Past Bad Interior Experience compact groups of their own.
- Apply the same visual treatment to Requirements & brief (property and timing, room scope, preferences and commitments), Site photos & references (site evidence and property documents), and Handover (intro call and Messaging status).
- Put each section's optional remarks in a full-width group below its fields. Keep acknowledgement and save actions below the form.
- Use multiple columns where space permits and stack groups in reading order on narrow screens. Keep labels, option text, selected states and keyboard focus clear. Preserve the existing expansion chevron and keyboard behavior.

## Data and behavior

Preserve existing field IDs, allowed answers, required validation, saved values, and acknowledgement rules. The reference shows a numeric member stepper, while the current form stores member ranges such as 1–2 and 3–4. Keep the range dropdown so existing answers remain valid. Scope styling to Sales Estimation. Designer Internal Kick off and the backend are outside this redesign.

## Acceptance

All four sections use the grouped treatment, and every field and optional remarks area is available in its relevant state. Check the expanded layout on desktop and mobile for clipped options or horizontal overflow. Verify keyboard selection, saving a draft, acknowledgement, and read-only rendering using the existing form behavior.
