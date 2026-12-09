# Latha assistant naming

## Goal

Use **ask latha** for the private assistant on web and **Latha** for the assistant in Project Messages on web and mobile. The private mobile assistant keeps its current branding.

## Current behavior and evidence

- Web Project Messages uses the service author’s name for the timeline, quoted replies, action menus, and participant details. It also has hardcoded names in the chat header and structured answer states. See `frontend/src/features/messages/ChatTimeline.tsx`, `ChatParticipants.tsx`, `ProjectMessagesPage.tsx`, and `ChatAssistantResult.tsx`.
- Mobile Project Messages uses hardcoded assistant copy alongside author and participant data parsed in `mobile/src/features/messages/chatModel.ts`. That parser requires both `lisno-ai` and `Lisno AI` for service identity. The backend Mongoose model and OpenAPI schema encode the same values.
- The private assistant uses “Ask Lisno” for web and mobile launchers, panel headings, navigation, and accessible controls. Some answer and error states use “Lisno AI.” Backend services also generate assistant reply text and user-facing errors.

## Scope and approach

- In the web private assistant, replace the current feature name with **ask latha** in launchers, navigation, headings, and accessible controls. Use **Latha** when identifying the speaker or referring to the assistant in answers, status, and failure text. Adapt any private assistant API error copy that the web displays at the web presentation boundary so shared responses stay compatible with mobile.
- In Project Messages on web and mobile, use **Latha** for the assistant in author and participant names, previews, quoted replies, structured answers, status and failure text, and accessible labels. Update newly generated Project Messages assistant reply and error copy and current operations documentation.
- Keep the `lisno-ai` service ID and existing service-author API and persistence fields for compatibility with installed mobile builds. Derive the display name in updated clients from the service kind and ID. Use the same display rule for historical authors and nested quoted authors. Preserve human names even when they match the legacy assistant name or ID.
- Render the new name for the exact legacy canned reply when the content is attributable to the assistant, including quoted or preview text where the source can be established. Preserve stored message text, human-authored text, and historical notification and audit records.
- Existing routes, feature identifiers, Lisno product branding, assistant behavior, permissions, and persisted data stay as they are. Archived prototypes and historical specifications are outside the rename scope. No database migration is required.

## Risks and assumptions

- Changing the literal service-author name sent by the API would cause existing mobile builds to reject authors or participant responses. Keeping the API value stable lets those builds continue to work. Their local UI copy changes when they update.
- The web qualifier applies to the private assistant. Project Messages uses the same assistant name on web and mobile.

## Acceptance criteria

1. The private assistant on web uses **ask latha** for its feature label and **Latha** when naming its speaker. The private mobile assistant continues to use its existing labels.
2. Current and historical Project Messages assistant messages, quotes, and participant details show **Latha** in updated web and mobile clients. Human names and message content still render as entered.
3. New canned assistant replies and user-facing Project Messages backend errors use **Latha**. Existing mobile payloads, service identity, and access controls remain compatible.
4. Focused backend, web, and mobile tests cover the copy and legacy service-author payloads. Rendered interaction checks cover the visible and accessible labels for Project Messages and the web private assistant.
