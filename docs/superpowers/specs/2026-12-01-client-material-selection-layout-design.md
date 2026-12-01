# Client Material Selection layout in Design Flow

Redesign the Material selections disclosure inside Client Design Flow using the supplied reference. ProjectMaterialSelectionsPanel owns the header and pending count. MaterialSelectionDetail already displays current choices and a separate Previous revisions disclosure using the submitted material data.

Use a pale green header with a materials icon, title, short instruction, pending badge when applicable, and a chevron. Inside, show the Main Line name, room and current status together. Give Previous revisions its own bordered disclosure and show its actual count. On desktop, arrange each review row into Material, Brand, Material options and Status. Show the recorded material name, description and brand where available. Use the submitted photos in two option cards and highlight the approved photo with a green border, check and Approved material label. Show the recorded revision and status at the end of historical rows.

Keep current options selectable and approvable through the existing single-choice workflow. Previous revisions are read-only and use their recorded labels, photos and decisions. Keep image previews and accessible action names. On narrow screens, stack material metadata above the photos and status, allowing long names to wrap. Preserve Client visibility permissions, status rules, deep links, existing empty and error states, and Designer screens.

Verify pending, approved, no-options and mixed-revision states with real fixture values, keyboard disclosure and image preview controls, single-option approval, long names and desktop and mobile layouts. No backend or data migration is expected.
