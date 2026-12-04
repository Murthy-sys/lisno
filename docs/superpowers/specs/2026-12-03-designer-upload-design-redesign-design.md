# Redesign Upload Design in the Designer workspace

## Goal and current behavior

Match the reference’s compact hierarchy in the Designer’s Upload Design section. The current section already shows the design version and required layouts, but renders the saved sequence as text, coverage as a list, and upload forms with standard file inputs. The reference is the visual guide. Omit its decorative banner photograph.

## Design and interaction

- Use the existing Lisno green palette, typography and icons. Place the Upload Design heading, design version and existing upload guidance in a compact header.
- Put Required Layouts and its refresh action on one row when space allows. Show the saved option and its phases as a visual sequence, with clear status for missing required layouts. Continue the established Designer display rule that hides Production.
- Place missing layout labels in a single status strip. Continue to show processing, drawing review, refresh failures and other actionable blockers when applicable.
- Give each available layout its own upload card. Use two columns when both layouts are available and there is enough room, and stack on narrow screens. Each card has a keyboard-accessible Browse control, a single-file drop target, selected-file feedback and its own Upload button.
- Use the application’s actual supported formats and upload limits for any file guidance. Apply the same file rules to browsing and dropping. Preserve existing upload progress, errors and retry behavior.

## Scope and acceptance

Use the existing Designer variant of EstimateDesignUploads and its RequiredLayoutUploads component. Keep other views, permission gates, saved choices, upload APIs, drawing extraction and review behavior intact. The upload cards must reflect the saved option and server-provided layout requirements. Verify both options, empty and missing states, selected-file and upload states, read-only behavior, keyboard browsing and narrow layout. No changes to data or backend contracts are required. No open decisions.
