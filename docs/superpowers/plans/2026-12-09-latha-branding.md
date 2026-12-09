# Latha assistant naming task plan

Approved specification is [Latha assistant naming](../specs/2026-12-09-latha-branding-design.md).

## Status and ownership

Specification and task plan approved on 2026-12-09. User selected Mode A. Implementation and the focused verification run are complete, with the broader verification limitations recorded below. The initial worktree contained only the untracked specification and plan.

The primary agent owns interpretation, integration, documentation, and final verification. In Mode B, it also owns all implementation. In Mode A, the three implementation slices below have independent directory ownership and can run concurrently after task 1. Each writer owns the associated tests and must preserve other writers’ changes.

## Tasks

### 1. Confirm presentation boundaries

Owner is the primary agent. Trace web and mobile author, quote, participant, and conversation-preview rendering, including persisted or cached legacy payloads. Trace the web private assistant launchers and error presentation. Confirm where mobile private assistant screens reuse Project Messages components so the approved mobile private assistant labels are preserved.

Keep the service kind, stable ID, and wire-format name compatible with existing clients. Apply the display rename only when the kind and ID establish the assistant identity. Convert the exact legacy canned reply only when its source is attributable to that assistant. Use narrowly scoped presentation helpers where multiple consumers need the rule.

Acceptance criteria 1–3 define the boundaries for all writers. Complete this task before tasks 2–4.

### 2. Update web presentation

Owner is the web slice, limited to `frontend/`.

- Update `src/features/ask-lisno/`, `AskLisnoLauncher.tsx`, and other discovered web entry points to show lowercase **ask latha** for the feature name and **Latha** for the speaker. Adapt displayed backend errors within the web presentation layer.
- Update `src/features/messages/` to show **Latha** in the timeline, quoted replies, message action labels, participants, conversation previews, headers, structured answers, and status/error copy.
- Retain compatible wire types and identify the service through kind and ID. Update existing rendered tests and add targeted regression cases only where needed for legacy authors, canned replies, and matching human names.

Depends on task 1. Covers acceptance criteria 1, 2, and 4.

### 3. Update mobile Project Messages presentation

Owner is the mobile slice, limited to `mobile/`.

- Update Project Messages presentation in `src/features/messages/`, including the `chatModel.ts` presentation boundary, group information, timeline, quoted replies, previews, and assistant recovery and result UI.
- Keep legacy API payload parsing valid and render the assistant as **Latha**. Account for shared components used by the private mobile assistant according to task 1’s findings.
- Update existing model and rendered interaction tests. Cover historical service authors and quoted canned replies, human-name preservation, and the existing private mobile assistant labels.

Depends on task 1. Covers acceptance criteria 1, 2, and 4.

### 4. Update generated Project Messages copy

Owner is the backend slice, limited to `backend/`.

Change generated canned replies and user-facing assistant errors in `src/services/project-chat-assistant.service.ts` to **Latha**. Update affected service test expectations while retaining assertions for the existing service-author payload. Inspect related Project Messages response paths for additional generated name copy.

Depends on task 1. Covers acceptance criterion 3 and its regression checks in criterion 4.

### 5. Integrate and review

Owner is the primary agent. Depends on tasks 2–4.

Update `docs/operations/project-messages-ai.md` to explain the current visible names and compatibility fields. Review the integrated diff and search active code for remaining displayed names. Check old-name occurrences individually because API literals and private mobile labels are intentional. Verify that humans with matching names or IDs retain their identity and that quoted-message handling requires attributable service identity.

In Mode A, run an `integrity_reviewer` after writers finish, resolve findings, then run a `verification_runner`. In Mode B, perform the equivalent review and verification inline.

### 6. Verify the integrated result

Owner is the primary agent or the Mode A verification runner. Depends on task 5.

- Backend focused checks run from `backend` using `npm test -- tests/project-chat-assistant.test.ts tests/project-chat-assistant-routes.test.ts`, followed by `npm run typecheck` and `npm run build`.
- Web focused checks run from `frontend` using `npm test -- src/features/messages src/features/ask-lisno src/features/estimates/AskLisnoLauncher.test.tsx`, plus existing tests for any other changed launcher consumers. Run `npm run typecheck` and `npm run build`.
- Mobile focused checks run from `mobile` using `npm test -- --runInBand src/features/messages src/features/ask-lisno`, followed by `npm run typecheck` and `npm run export:android`.
- Rendered tests verify visible names, accessible control names, opening the private web assistant, Project Messages answer interactions, and recovery states. Inspect web launchers and Project Messages at desktop and narrow widths using local fixture data to check clipping and accessible operation. Record any unavailable runtime checks explicitly.
- Run `git diff --check` and `git status --short`. Report exact checks and results, any verification gaps, and temporary build or QA output paths. Clean up only task-created temporary outputs where safe.

Criterion 1 maps to web launcher/private assistant tests and mobile private assistant regression checks. Criterion 2 maps to author, participant, quote, and preview tests. Criterion 3 maps to backend service tests and legacy payload parsing. Criterion 4 maps to the combined rendered and regression checks above.

## Execution evidence

- Backend `npm test -- tests/project-chat-assistant.test.ts tests/project-chat-assistant-routes.test.ts tests/ask-lisno.test.ts` passed 92 tests. `npm run typecheck` and `npm run build` passed after integration.
- Web `npm test -- src/features/messages src/features/ask-lisno src/features/estimates/ClientFullPlanNav.test.tsx src/features/estimates/EstimateReviewPanel.collapsible.test.tsx` passed 399 tests in 31 files. `npm run typecheck` and `npm run build` passed. Vite reported its existing large-chunk warning.
- Web `AskLisnoLauncher.test.tsx` has 34 failing and 14 passing tests. An isolated archive of the original HEAD reproduced the identical 34 failing test names. These fixtures predate the current disclosure-policy contract and quick-prompt copy. Logs are `/tmp/latha-web-tests.log` and `/tmp/latha-web-baseline.log`; the temporary archive was removed.
- Mobile `npm test -- --runInBand src/features/messages src/features/ask-lisno` passed 323 tests with one failure in the self-assignment MessageActionSheet test, which finds duplicate “Me · admin” labels. An initial isolated run reproduced it. Final `npm test -- --runInBand src/features/messages/MessageActionSheet.test.tsx` runs against an isolated original HEAD archive and the current tree both passed all 9 tests. The earlier failure is transient; its cause remains undetermined. The temporary archive was removed.
- Final mobile `npm test -- --runInBand src/features/messages/chatModel.test.ts src/features/messages/ChatEnhancementsUI.test.tsx src/features/messages/ChatGroupInfo.test.tsx src/features/ask-lisno/AskLisnoRules.integration.test.tsx` passed all 71 tests. ChatGroupInfo emits an existing React act warning.
- Mobile `npm run export:android` passed. `npm run typecheck` fails at `src/features/design-plans/DesignSignoffPanel.tsx:62`, where the existing label map omits `awaiting_designer_renders`. The file matches HEAD.
- Playwright inspection used synthetic fixtures at 1440×1000 and 390×844 for Project Messages and the private assistant. Confirmed visible and accessible names, message and conversation previews, dialog sizing, composer focus, and Escape returning focus to **ask latha**. No page overflow or application render errors occurred. Development HMR reconnected during concurrent edits.
- Integrity review found one application-owned support fact that could expose the old private name through structured facts or interpolated narrative. The source sentence now reads “Your private question is not sent to them.” Review confirmed closure and found no remaining defects.
- `git diff --check` passed. Task screenshots under `output/playwright/latha-rename/` and task `.playwright-cli` snapshots/logs were removed after inspection. The local QA browser and server were stopped. Build outputs remain in ignored `backend/dist/`, `frontend/dist/`, and `mobile/dist/android/` directories.

Full repository suites, replica-set tests, and native-device interactions were outside the focused verification run. Production execution and database migration were outside this implementation. The rename has focused regression and rendered coverage; the broader test and mobile typecheck failures above remain verification limitations.
