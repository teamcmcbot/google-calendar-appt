# Frontend Implementation Plan

## 1. Purpose

This document defines the implementation plan for the first usable version of the Google Calendar appointment application described in:

- `README.md`
- `specs/static-react-frontend.md`

The first release is a mobile-first, static React application hosted locally during initial development and eventually deployed to Amazon S3 and CloudFront. It allows a private family audience to authorize access to Google Calendar, view one selected writable calendar, create events, and explicitly edit existing events.

The application also supports uploading appointment screenshots or photos. During the initial frontend implementation, a mock extraction service will return representative OCR/LLM results. A later integration will replace the mock with an API hosted in the separate `zhenwei-dev-api` repository.

This document is for final review before implementation begins. It does not authorize or include Terraform or backend implementation.

## 2. Confirmed Product Decisions

The following decisions have been confirmed:

1. The MVP supports both creating events and editing an existing event explicitly selected by the user.
2. The month view displays events from one selected writable calendar.
3. Calendar events are loaded by visible date range and cached in memory by calendar and month. The entire calendar history is not downloaded.
4. Users can navigate directly to a selected year and month.
5. After a successful create or update, the application navigates to the event's month, refreshes that month from Google, and displays the saved event.
6. The user experience is mobile-first, with responsive desktop support.
7. Selecting an existing event opens the same editor used for new events.
8. Selecting a screenshot or photo starts extraction immediately.
9. Extraction updates only the editable draft. It never writes directly to Google Calendar.
10. The user must review and explicitly submit the draft before creating or updating an event.
11. The default event duration is 60 minutes.
12. The default time zone is detected from the browser or operating system.
13. The mock extraction implementation includes several success, partial, ambiguous, and failure scenarios.
14. The initial audience is a private family group.
15. Local frontend completion and validation precede Terraform and AWS deployment work.
16. Automatic duplicate detection and automatic event matching are not part of this MVP.
17. Google Places resolution is browser-owned. The extraction Lambda returns source location text and never calls Places.
18. After a real extraction response, the browser queries Places for the extracted main venue and asks the user to confirm a candidate; it never silently accepts the first result.

## 3. Scope

### 3.1 In scope

- React, TypeScript, and Vite application scaffold.
- Mobile-first responsive interface.
- Google Identity Services OAuth token flow.
- Session-scoped Google access token management using `sessionStorage` so authorization survives a refresh without persisting across browser-tab sessions.
- Listing and selecting writable Google calendars.
- Remembering and revalidating the selected calendar preference.
- Current-month calendar view.
- Previous month, next month, today, and direct year/month navigation.
- Range-based event retrieval for the selected calendar.
- In-memory event caching by selected calendar and visible month.
- Loading, empty, error, reconnect, and retry states.
- New event editor.
- Existing event editor opened by selecting an event.
- All-day and timed event representation if supported by returned Google events.
- Event title, date, start time, end time, time zone, location, and description fields.
- Default 60-minute duration for newly selected start times.
- Image selection from mobile camera/photo library or desktop file picker.
- Local image preview and removal.
- Immediate mock extraction after image selection.
- Multiple deterministic mock extraction scenarios.
- Review of extracted values before submission.
- Creating events with Google Calendar `events.insert`.
- Updating explicitly selected events with Google Calendar `events.patch`.
- Navigating to and refreshing the saved event's month.
- Unit, component, integration, and browser-level tests proportional to the MVP.
- Documentation for local configuration and Google OAuth setup.

### 3.2 Out of scope

- Backend OCR, vision, LLM, or Google Places implementation.
- Terraform and AWS hosting infrastructure in the initial frontend phase.
- Production connection to `zhenwei-dev-api`.
- Server-side Google Places lookup.
- Automatic duplicate detection.
- Automatic matching or selection of an event to update.
- Silent event creation or modification.
- Creating, renaming, sharing, or deleting Google calendars.
- Deleting Google Calendar events.
- Recurring-event creation or recurrence-rule editing.
- Attendee management or invitation sending.
- User accounts, application profiles, or an application database.
- Offline event editing or background synchronization.
- Persisting calendar event data, screenshots, extracted medical details, or OAuth tokens.
- A permanent appointment history within the application.
- Broad public launch and Google OAuth production verification work.

## 4. Technical Architecture

### 4.1 Runtime topology

```text
Browser
  |
  +-- Google Identity Services
  |     +-- issues a short-lived Calendar access token
  |
  +-- Google Calendar REST API
  |     +-- list calendars
  |     +-- list visible events
  |     +-- create event
  |     +-- update selected event
  |
  +-- Appointment extraction service
        +-- MVP: in-browser mock adapter
        +-- Later: zhenwei-dev-api HTTP adapter
```

Google Calendar access remains entirely between the browser and Google. The future extraction backend must never receive the Google Calendar access token.

### 4.2 Proposed technology choices

- React with TypeScript.
- Vite for development and production builds.
- A calendar UI library that supports responsive month views and programmatic navigation, selected during implementation after confirming bundle size, accessibility, mobile behavior, and license.
- A lightweight form and schema-validation approach for event drafts and extraction responses.
- Native `fetch` through typed API wrappers for Google Calendar and the future extraction API.
- A focused test stack for unit/component tests and browser-level workflow verification.

Exact dependency versions and final library choices will be recorded when the scaffold is created. Dependencies should be kept minimal, and no Google Calendar JavaScript client is required because the REST API is sufficient.

### 4.3 Proposed source structure

```text
application/
  src/
    app/
      App.tsx
      providers/
      config/
    auth/
      googleIdentity.ts
      authStore.ts
      authTypes.ts
    calendar/
      api/
        googleCalendarClient.ts
        googleCalendarTypes.ts
      cache/
        eventRangeCache.ts
      components/
        CalendarToolbar.tsx
        CalendarView.tsx
        CalendarSelector.tsx
        EventSummary.tsx
      mapping/
        googleEventMapper.ts
      models/
        calendar.ts
        calendarEvent.ts
    event-editor/
      components/
        EventEditor.tsx
        EventFields.tsx
        ImagePicker.tsx
        ExtractionFeedback.tsx
      mapping/
        eventDraftMapper.ts
      models/
        eventDraft.ts
      validation/
        eventDraftSchema.ts
    extraction/
      appointmentExtractionService.ts
      extractionTypes.ts
      mock/
        mockExtractionService.ts
        mockScenarios.ts
      api/
        apiExtractionService.ts
    preferences/
      preferenceStore.ts
    shared/
      components/
      errors/
      time/
      utils/
    test/
      fixtures/
      setup.ts
```

The structure may be adjusted during implementation, but the boundaries between authentication, Calendar access, event editing, extraction, and safe preferences should remain explicit.

## 5. Domain Model

### 5.1 Authorization session

```ts
type AuthSession = {
  accessToken: string;
  expiresAt: number;
};
```

The short-lived session is stored in `sessionStorage` so it survives a page refresh but is cleared when the browser tab closes. The application treats a missing or expired token as signed out and provides an explicit reconnect action.

### 5.2 Writable calendar

```ts
type WritableCalendar = {
  id: string;
  summary: string;
  description?: string;
  primary: boolean;
  accessRole: "owner" | "writer";
  backgroundColor?: string;
  foregroundColor?: string;
  timeZone?: string;
};
```

Only calendars with `owner` or `writer` access roles are selectable in the MVP because the selected calendar is both the displayed calendar and the destination for creates and updates.

### 5.3 Calendar event

The internal event type should preserve the Google event ID and editing metadata while presenting normalized values to the UI.

```ts
type CalendarEvent = {
  id: string;
  calendarId: string;
  title: string;
  description?: string;
  location?: string;
  start: string;
  end: string;
  timeZone?: string;
  allDay: boolean;
  status?: "confirmed" | "tentative" | "cancelled";
  etag?: string;
  htmlLink?: string;
};
```

Cancelled events should not normally appear in the month view. Event IDs and optional `etag` values are retained in memory to support explicit updates and concurrency handling.

### 5.4 Editable event draft

```ts
type EventDraft = {
  source: "new" | "existing";
  eventId?: string;
  calendarId: string;
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  timeZone: string;
  allDay: boolean;
  location: string;
  description: string;
  originalEtag?: string;
};
```

The editor operates on this draft rather than mutating the month-view event. Closing or cancelling the editor discards the draft.

### 5.5 Extraction response

The mock and future API adapters must expose the same normalized result.

```ts
type AppointmentExtractionResult = {
  title?: string;
  start?: string;
  end?: string;
  timeZone?: string;
  location?: {
    sourceText?: string;
    primary?: {
      sourceName?: string;
      sourceAddress?: string;
    };
    secondary?: {
      building?: string;
      block?: string;
      level?: string;
      unit?: string;
      clinic?: string;
      department?: string;
      room?: string;
      arrivalInstructions?: string;
    };
  };
  description?: string;
  confidence?: Record<string, number>;
  warnings?: string[];
};
```

The extraction boundary should validate unknown responses before they enter application state. Missing fields are valid and must not be treated as transport failures.

## 6. Application State

### 6.1 State categories

The application will maintain separate state for:

- Authorization session.
- Available writable calendars.
- Selected calendar ID.
- Visible calendar date/month.
- In-memory event cache.
- Active event draft.
- Selected image and object URL.
- Extraction status, result, warnings, and error.
- Create/update submission status.
- User-facing notifications.

The implementation may use React context, reducer-based stores, or a small state library. The choice should favor explicit state transitions and testability over a large global store.

### 6.2 Event cache strategy

The application must not retrieve all historical events. It should cache events by:

```text
calendar ID + normalized visible date range
```

For a month grid, the requested range should include the leading and trailing days shown from adjacent months. Requests should use:

- `singleEvents=true` so recurring instances are expanded for display.
- `orderBy=startTime`.
- Inclusive lower time bound and exclusive upper time bound.
- Pagination until `nextPageToken` is absent.
- The selected calendar ID encoded safely in the request path.

When navigation changes the visible range:

1. Render cached data if it exists and is still valid.
2. Otherwise show a non-blocking loading state.
3. Retrieve all pages for the visible range.
4. Normalize the response and store it in memory.
5. Ignore or cancel stale responses if the calendar or visible month changes during the request.

Cache invalidation occurs when:

- The selected calendar changes.
- The authorized Google account/session changes.
- The user signed out.
- An event is created or updated in an affected range.
- A Calendar API response indicates authorization or synchronization failure.
- The page reloads.

The cache does not need durable persistence or a complex expiry policy for the MVP. A manual refresh action may be included to retrieve external changes made in Google Calendar.

## 7. Authentication and Authorization Flow

### 7.1 Google connection

1. Load Google Identity Services once.
2. Initialize the OAuth token client with the public OAuth client ID.
3. Request the minimum Calendar scopes needed to list calendars and read/write events.
4. Initiate the request only following a user action.
5. Store the resulting access token and calculated expiry time in `sessionStorage`, and restore it only while it remains unexpired.
6. Retrieve writable calendars.
7. Revalidate any stored selected-calendar preference against the returned list.
8. Select the valid stored calendar or fall back to the primary writable calendar, then the first writable calendar.
9. Retrieve events for the current visible month.

Likely scopes:

```text
https://www.googleapis.com/auth/calendar.calendarlist.readonly
https://www.googleapis.com/auth/calendar.events
```

The exact scope behavior and Google consent configuration must be verified during integration.

### 7.2 Token expiry and API authorization failures

- Check token expiry before Calendar requests.
- Treat Google HTTP `401` responses as requiring reconnection.
- Do not automatically open a popup without a user gesture.
- Preserve only safe navigation state while signed out.
- Discard loaded event data and active sensitive drafts when the authorized session is intentionally signed out.
- Provide a clear reconnect action and return to the current month after reconnection where practical.

### 7.3 Account identity limitation

Calendar authorization alone may not provide a stable application-level user identifier. Therefore, the selected calendar ID can be stored as a convenience value but must always be revalidated against the calendars returned for the current authorization session.

## 8. Calendar User Experience

### 8.1 Connected month view

The primary connected screen contains:

- Application header and connection status.
- Selected writable-calendar control.
- Calendar toolbar with previous, today, next, and direct month/year selection.
- Month grid.
- Loading, empty, and error states within the calendar region.
- Prominent mobile-friendly `Add event` action.
- Optional refresh action.

The default visible date is the current date according to the browser.

### 8.2 Month and year navigation

- Previous and next controls move exactly one calendar month.
- Today returns to the current month.
- Direct navigation accepts a valid month and year.
- Navigation updates the visible month immediately and loads the required range.
- Rapid navigation must not allow an older request to overwrite the newest visible month.
- The selected visible date remains in memory only.

### 8.3 Event display

- Show concise event titles in the grid.
- Visually distinguish all-day and timed events.
- Support multiple events per day without breaking the mobile grid.
- Provide an accessible way to reveal overflow events.
- Selecting an event opens the editor with values mapped from that event.
- Calendar event content should not be copied into durable browser storage.

## 9. Event Editor

### 9.1 Editor presentation

- Use a full-screen sheet/page on small screens.
- A modal or side sheet may be used on larger screens.
- Clearly identify `New event` versus `Edit event` mode.
- Retain a visible close/cancel action.
- Warn before discarding changes if the draft is dirty.
- Trap and restore keyboard focus when rendered as a modal.

### 9.2 Fields

The MVP editor contains:

- Title, required.
- All-day toggle if all-day event editing is included in the final UI design.
- Date, required.
- Start time, required for timed events.
- End time, required for timed events.
- Time zone, detected by default and editable or correctable.
- Location.
- Description.
- Selected destination calendar, displayed and fixed to the currently selected calendar for MVP simplicity.
- Optional screenshot/photo input.

The browser time zone is detected with:

```ts
Intl.DateTimeFormat().resolvedOptions().timeZone;
```

If the result is absent or invalid, fall back to `Asia/Singapore` for this private-family MVP and visibly show the resulting choice.

### 9.3 Defaults for a new event

- Date defaults to the date selected from the calendar, if the Add action originated from a day cell; otherwise use today.
- Time zone defaults to the detected browser time zone.
- End time defaults to 60 minutes after the chosen start time.
- If the user edits the start time while the duration is still at its default, move the end time to retain 60 minutes.
- Once the user explicitly edits the end time, do not unexpectedly overwrite it when the start changes; validate instead.

### 9.4 Existing-event editing

- Populate the draft from the selected Google event.
- Retain the Google event ID only in memory.
- Preserve an `etag` when available for conflict detection.
- Editing never changes the calendar event until the user presses `Save changes`.
- Cancelling returns to the month view without making a Google request.
- Recurring instances may be displayed, but modifying recurrence or choosing between one occurrence and a series is out of scope. If safe single-instance updates cannot be guaranteed, recurring events should be shown as read-only with a clear explanation in the MVP.

### 9.5 Validation

Before submission:

- Title must not be blank.
- Date must be valid.
- Start and end date/time values must be valid.
- End must be after start for timed events.
- Time zone must be a recognized IANA time-zone identifier where the platform supports validation.
- Description and location must respect practical length limits.
- The selected calendar must still be writable.
- Extraction warnings do not block submission unless required fields remain invalid.

Validation messages must appear next to the relevant field and be announced accessibly.

## 10. Screenshot and Mock Extraction Flow

### 10.1 Image selection

The image input should accept common mobile image formats supported by the browser and provide a camera/photo-library-friendly experience.

On selection:

1. Validate that a single supported image was chosen.
2. Validate an initial configurable size limit that can later match the real API.
3. Create a temporary preview URL.
4. Show the preview and extraction progress.
5. Immediately invoke the extraction service.
6. Disable conflicting extraction actions while the request is active.
7. Allow cancellation or replacement where practical.
8. Revoke the prior preview URL when replacing/removing the image or closing the editor.

### 10.2 Applying extracted values

Extraction results update the draft, not Google Calendar.

For a new event:

- Populate every returned field.
- Leave missing fields at their current/default values.

For an existing event:

- Returned fields replace the corresponding values in the editable draft.
- Missing fields do not erase existing values.
- The UI should summarize which fields changed.
- Low-confidence or ambiguous fields should be visually identified.
- The user can manually correct or undo changes before saving.

The initial implementation should keep a pre-extraction draft snapshot so that the user can restore values if the extraction result is undesirable.

For a real API response with a main venue:

1. Populate the Location field from `primary.sourceName`, `primary.sourceAddress`, or `sourceText`.
2. Automatically start the existing Singapore-scoped browser Places autocomplete query.
3. Present candidates and require the user to select one; do not silently choose the first result.
4. Replace the editable Location value with the confirmed Places display name and formatted address.
5. Format building, block, level, unit, clinic, department, room, and arrival instructions into the editable Description.
6. If Places returns no suitable result or is unavailable, preserve manual editing and the extracted source text.

### 10.3 Mock scenarios

The mock adapter should support deterministic scenarios suitable for development and automated testing:

1. Complete appointment with high confidence.
2. Partial appointment missing end time and location details.
3. Ambiguous date or time with warnings and lower confidence.
4. Location-rich medical appointment with clinic/level details.
5. Unsupported or unreadable image response.
6. Simulated service timeout or transport failure.

Scenario selection may use fixture filename conventions, a development-only control, or an injectable test adapter. Development-only controls must not appear in a production build unless deliberately enabled.

### 10.4 Future API adapter

The future adapter will:

- Read its endpoint from `VITE_EXTRACTION_API_URL` or an equivalent build-time setting.
- Send the image as multipart form data unless the backend contract specifies otherwise.
- Apply request timeout and cancellation.
- Validate response JSON at runtime.
- Map the backend contract into `AppointmentExtractionResult`.
- Trigger browser-owned Places confirmation from extracted main-venue text; no Google Maps key or Places result is expected from the backend.
- Never send the Google Calendar access token.
- Avoid logging request images or extracted medical content.

The backend API contract should be finalized jointly with `zhenwei-dev-api` before this adapter is enabled.

## 11. Google Calendar API Integration

### 11.1 List writable calendars

- Call `calendarList.list` after authorization.
- Follow pagination.
- Filter to `owner` and `writer` roles.
- Normalize only fields needed by the frontend.
- Handle no-writable-calendar state explicitly.
- Revalidate the stored selected-calendar ID.

### 11.2 Retrieve visible events

- Call `events.list` for the selected calendar and visible grid range.
- Expand recurring events with `singleEvents=true`.
- Order by start time.
- Follow pagination.
- Filter cancelled events unless a specific UI need arises.
- Normalize all-day and timed events.
- Protect against stale responses during navigation/calendar changes.

### 11.3 Create event

1. Validate the draft.
2. Map it into a Google Calendar event resource.
3. Disable duplicate submission while the request is active.
4. Call `events.insert` on the selected calendar.
5. On success, close or transition the editor to success state.
6. Determine the saved event's month from the returned event.
7. Navigate to that month.
8. Invalidate and reload the corresponding cached range.
9. Locate and highlight the returned event ID where possible.
10. Release image and extraction state from memory.

### 11.4 Update event

1. Confirm the draft originated from an explicitly selected event.
2. Validate the draft.
3. Map only supported editable fields.
4. Disable duplicate submission while the request is active.
5. Call `events.patch` for the selected calendar and event ID.
6. Use conditional update protection with the original `etag` where supported by the chosen request approach.
7. If Google reports a conflict, do not overwrite silently; ask the user to reload the latest event.
8. On success, navigate to the returned event's month.
9. Invalidate both the original and new month if the event date changed.
10. Reload the target month and highlight the saved event.
11. Release image and extraction state from memory.

### 11.5 Error handling

Normalize Google API failures into user-oriented categories:

- Authorization expired or revoked.
- Insufficient permissions.
- Calendar no longer writable.
- Event deleted or changed elsewhere.
- Rate limited or temporarily unavailable.
- Network unavailable.
- Invalid request caused by unsupported event data.

Errors must not expose tokens, raw authorization headers, or unnecessarily reproduce sensitive event descriptions.

## 12. Preferences and Persistence

Only safe preferences may be stored locally:

```ts
type Preferences = {
  selectedCalendarId?: string;
  defaultDurationMinutes: 60;
  defaultTimeZone?: string;
};
```

Do not persist:

- OAuth access tokens in durable storage such as `localStorage` or IndexedDB. A short-lived token may be kept in `sessionStorage` for refresh continuity.
- Calendar event lists or event details.
- Event drafts.
- Screenshot/image data.
- Extraction results.
- Medical details.
- Google API response bodies.

Preference reads must tolerate invalid or outdated values. The selected calendar ID is never trusted until it is found in the current authorized user's writable-calendar response.

## 13. Privacy and Security Requirements

- Access tokens are limited to the current browser-tab session through `sessionStorage`, are checked for expiry during restoration, and are removed on sign-out or authorization failure.
- No sensitive application state is persisted by default.
- No tokens or sensitive payloads are written to logs.
- Screenshots are held only as browser `File` objects and temporary preview URLs during the active editor session.
- Preview URLs are revoked promptly.
- Sensitive draft state is cleared after successful submission, cancellation, sign out, or editor teardown.
- The UI must disclose that a future production screenshot will be sent to an extraction service and configured AI provider.
- Production error reporting, if later added, must redact request bodies, tokens, event descriptions, and extracted content.
- The future backend needs real abuse protection; CORS alone is not authentication.
- The private-family audience can initially use a Google OAuth test-user configuration, subject to Google's current test-user and consent-screen constraints.
- A restrictive Content Security Policy and other static-hosting headers will be designed during the Terraform phase, with Google Identity and API origins explicitly accounted for.

## 14. Accessibility and Mobile Requirements

- Design from narrow mobile widths upward.
- All controls meet practical touch-target sizing.
- Calendar navigation, event selection, form fields, upload controls, and dialogs are keyboard accessible.
- Use visible focus states.
- Do not communicate confidence or errors by color alone.
- Loading and submission status should be announced to assistive technology.
- Dialog/sheet focus must be managed correctly.
- Form errors must be associated with fields.
- Month cells need meaningful accessible labels, including date and event count.
- Respect reduced-motion preferences.
- Verify portrait mobile layout with the on-screen keyboard open.
- Long titles, descriptions, locations, and multiple events must not cause horizontal overflow.

## 15. Configuration

Expected build-time variables:

```text
VITE_GOOGLE_CLIENT_ID=
VITE_EXTRACTION_MODE=mock
VITE_EXTRACTION_API_URL=
VITE_DEFAULT_TIME_ZONE=Asia/Singapore
VITE_MOCK_EXTRACTION_SCENARIO=
```

Only the Google OAuth client ID and public endpoint/configuration values belong in the frontend. No client secret, OpenRouter key, AWS credential, or backend secret may be included in Vite environment files or the built bundle.

Provide:

- `.env.example` with public placeholders.
- Clear local setup documentation.
- Runtime checks that fail with actionable configuration messages.
- Separate development-only mock settings from production settings.

## 16. Testing Strategy

### 16.1 Unit tests

- Browser time-zone detection and fallback.
- Date/time conversion and 60-minute default behavior.
- Google event to internal event mapping.
- Draft to Google insert/patch payload mapping.
- All-day versus timed-event mapping.
- Extraction response validation and mapping.
- Writable-calendar filtering.
- Preference validation.
- Cache key creation and invalidation.
- Target-month calculation after save.

### 16.2 Component tests

- Sign out and connected application states.
- Calendar selector behavior.
- Month/year navigation.
- Loading, empty, and error calendar states.
- New event defaults.
- Existing-event draft population.
- Validation errors.
- Immediate extraction after image selection.
- Partial extraction preserving existing values.
- Existing-event extraction replacement and undo.
- Create/update loading and error states.
- Dirty-draft close confirmation.

### 16.3 Integration tests with mocked HTTP

- Authorization callback followed by writable-calendar retrieval.
- Paginated calendar and event responses.
- Visible-range event loading and cache reuse.
- Calendar change invalidating cached events.
- Rapid navigation ignoring stale responses.
- Successful event creation and target-month navigation.
- Event creation in a different month from the current view.
- Successful event update after changing its date to another month.
- `401`, `403`, `404`, `409/412`, `429`, and `5xx` handling as applicable.
- Token expiry and reconnect behavior.

### 16.4 Browser-level tests

At minimum, automate or manually verify:

1. Connect flow with a replaceable Google test boundary.
2. Select a calendar and view the current month.
3. Jump to an arbitrary month/year.
4. Create an August event while viewing July and land in August after save.
5. Open an existing event, edit it, save it, and see the refreshed result.
6. Select an image and receive each mock extraction outcome.
7. Correct extracted values before saving.
8. Verify mobile editor layout and focus behavior.

Real Google integration should also receive a focused manual test against a dedicated test calendar before the MVP is considered complete.

## 17. Implementation Phases

### Phase 0: Requirements and project decisions

Deliverables:

- Approve this implementation plan.
- Record final dependency choices.
- Confirm Google Cloud OAuth development/test configuration.
- Decide whether recurring instances are read-only or single-instance editable in the MVP.
- Confirm the initial image size/type constraints used by the mock boundary.

Exit criteria:

- No unresolved product decision blocks the scaffold.

### Phase 1: Application scaffold and design foundation

Tasks:

- Create the Vite React TypeScript application under `application/`.
- Configure linting, formatting, type checking, and tests.
- Establish responsive layout, design tokens, shared controls, and accessibility baseline.
- Add environment configuration validation.
- Define normalized domain types and error types.
- Add fixture events and writable calendars.

Exit criteria:

- Development server and production build succeed.
- Static checks and baseline tests pass.
- Mobile and desktop application shells render correctly.

### Phase 2: Local calendar experience

Tasks:

- Implement calendar toolbar and direct month/year navigation.
- Implement the responsive month view using fixture events.
- Implement event overflow behavior and event selection.
- Add local in-memory range cache abstraction.
- Implement loading, empty, and error presentation states.

Exit criteria:

- Users can navigate months and years with fixtures.
- The calendar remains usable at agreed mobile breakpoints.
- Selecting an event can open a placeholder editor draft.

### Phase 3: Event editor and validation

Tasks:

- Implement new and existing editor modes.
- Add fields, detected time zone, and 60-minute defaults.
- Add dirty-state tracking and discard confirmation.
- Add validation and accessible error messages.
- Implement mappings between internal events, drafts, and Google payload shapes.

Exit criteria:

- New and existing fixture events can be reviewed and edited locally.
- Invalid drafts cannot be submitted.
- Date/time and time-zone behavior is covered by tests.

### Phase 4: Image selection and mock extraction

Tasks:

- Implement image selection, validation, preview, replace, and removal.
- Define the extraction service interface.
- Implement all agreed mock scenarios with simulated latency.
- Start extraction immediately after selection.
- Apply returned fields to new and existing drafts.
- Add changed-field, confidence, warning, failure, and undo behavior.
- Ensure temporary URLs and image state are released.

Exit criteria:

- All mock scenarios are reproducible.
- Missing extracted fields do not erase valid existing values.
- No extraction result can bypass review and submit automatically.

### Phase 5: Google authorization and calendar selection

Tasks:

- Load and initialize Google Identity Services.
- Implement connect, reconnect, expiry, and sign out behavior.
- Implement writable-calendar retrieval and pagination.
- Add selected-calendar preference and revalidation.
- Handle no-writable-calendar and permission errors.

Exit criteria:

- A configured Google test user can authorize successfully.
- Only writable calendars are selectable.
- The token is not persisted.
- Changing/reconnecting sessions clears sensitive cached state.

### Phase 6: Google event retrieval and cache integration

Tasks:

- Implement the typed Google Calendar REST client.
- Retrieve all pages for the visible date range.
- Normalize timed, all-day, and recurring-instance results.
- Integrate the in-memory range cache.
- Protect the UI from stale asynchronous responses.
- Add manual refresh.

Exit criteria:

- The selected calendar's events appear in the current month.
- Direct navigation retrieves the correct date range.
- Previously visited months can reuse in-memory data.
- Changing calendars cannot show events from the prior calendar.

### Phase 7: Create and update integration

Tasks:

- Implement `events.insert` from a validated new draft.
- Implement `events.patch` from an explicitly selected existing event.
- Add duplicate-submit protection and concurrency handling.
- Navigate to the saved event's month.
- Invalidate and refresh affected month ranges.
- Highlight the saved event when possible.
- Clear sensitive editor and image state after success.

Exit criteria:

- Creating an event in a different month navigates to that month and shows the Google-confirmed event.
- Editing an existing event refreshes and shows its saved values.
- Moving an event between months invalidates all affected cache ranges.
- Failures never discard the user's draft without warning.

### Phase 8: Hardening and local MVP validation

Tasks:

- Complete automated tests.
- Run responsive and accessibility checks.
- Verify token, logging, persistence, and image-lifecycle rules.
- Test against a dedicated Google test calendar.
- Document setup, configuration, known limitations, and manual test steps.
- Perform production build and local static-server smoke test.

Exit criteria:

- All MVP acceptance criteria pass.
- Static checks and automated tests pass.
- No known high-severity privacy, authorization, or data-loss defect remains.
- The frontend is ready for Terraform/AWS work as a separate approved phase.

## 18. MVP Acceptance Criteria

The local frontend MVP is complete when:

1. A configured family test user can connect Google Calendar.
2. The user can select one writable calendar.
3. Only events from that selected calendar appear in the calendar view.
4. The current month is shown initially.
5. The user can navigate previous/next, return to today, and jump to a selected month/year.
6. Event ranges are loaded on demand and cached only in memory.
7. The user can create a valid timed event with a default 60-minute duration.
8. The browser/system time zone is detected and shown in the editor.
9. Selecting an existing event opens the same editor with its current values.
10. The user can explicitly save supported changes to that event.
11. Selecting an image immediately starts mock extraction.
12. Complete, partial, ambiguous, and failure mock scenarios are handled clearly.
13. Extracted values remain editable and never submit automatically.
14. After create/update, the app navigates to the saved event's month and refreshes it from Google.
15. A July-to-August create workflow lands in August and displays the new event.
16. A date-changing update invalidates both affected months as necessary.
17. Tokens, events, drafts, screenshots, and extracted medical details are not persisted.
18. The primary workflows are usable on a representative mobile viewport and keyboard accessible.
19. Production build, type checking, tests, and linting pass.

## 19. Risks and Mitigations

### Google OAuth consent and test-user restrictions

Risk: Calendar scopes and private-family distribution may still require correct Google Cloud consent-screen and test-user configuration.

Mitigation: Configure a development OAuth client early, keep scopes minimal, and test the real authorization flow before polishing the entire UI.

### Token expiry during editing

Risk: The token may expire while an event draft is open.

Mitigation: Detect expiry before submission, preserve the in-memory draft while asking the user to reconnect, then allow explicit retry. Do not persist the draft.

### Recurring-event updates

Risk: Updating an occurrence versus a series has special semantics and could surprise users.

Mitigation: Treat recurring instances as read-only initially unless single-instance update semantics are deliberately implemented and tested.

### Time-zone and daylight-saving behavior

Risk: Browser-local date controls and ISO timestamps can shift appointment times if converted incorrectly.

Mitigation: Keep local date, time, and IANA time-zone values explicit in the draft; centralize conversions and test zones with and without daylight saving.

### Stale event data

Risk: Events can change directly in Google Calendar while cached in the app.

Mitigation: Provide refresh, reload after every mutation, keep cache session-only, and use `etag`-based conflict handling where supported.

### Sensitive screenshot handling

Risk: Appointment images can contain medical or personally identifying information.

Mitigation: Keep images only in active memory, revoke previews, avoid logging content, disclose future third-party processing, and clear state promptly.

### Mock/real API contract drift

Risk: A UI designed around unrealistic fixtures can be difficult to integrate with the real extraction API.

Mitigation: Define a strict normalized extraction boundary, include missing and ambiguous fields in mocks, and validate all adapter output at runtime.

## 20. Decisions Remaining Before Implementation

The following are implementation-level decisions that should be approved or resolved during Phase 0:

1. Whether recurring event instances are read-only in the MVP. Recommended: read-only.
2. Whether all-day event creation/editing is included. Recommended: support display and basic editing if the chosen calendar component handles it cleanly; otherwise keep creation focused on timed appointments.
3. Initial image constraints for the mock boundary. Recommended starting point: one image, JPEG/PNG/WebP where supported, maximum 10 MB, with the value configurable for the future API.
4. Whether a user can change the destination calendar inside an open editor. Recommended: keep it fixed to the currently selected calendar for the MVP.
5. Whether reminders should be exposed. Recommended: rely on the selected calendar's default reminders initially; add explicit reminder controls later.
6. Final calendar, form, validation, and test libraries after checking current maintenance status, accessibility, licenses, and bundle impact.

## 21. Post-MVP Follow-up

After local MVP acceptance, propose separate reviewed plans for:

1. The production extraction API contract and authentication model.
2. Integration with `zhenwei-dev-api`.
3. Terraform for S3, CloudFront, DNS, certificates, caching, and security headers.
4. Deployment automation and environment promotion.
5. Optional duplicate detection and user-assisted matching.
6. Optional reminders, recurring events, attendees, deletion, and broader calendar views.
