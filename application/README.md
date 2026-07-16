# Appt. frontend

Mobile-first React application for reviewing family appointments and creating or updating events in a selected Google Calendar.

## Local development

Requirements: Node.js 22 or later and npm.

```bash
npm install
cp .env.example .env.local
npm run dev
```

The app works without Google configuration through **Explore demo**. Demo data and changes live only in memory and reset when the page reloads.

To use a real Google Calendar, create a Google OAuth web client and set its public client ID:

```text
VITE_GOOGLE_CLIENT_ID=000000000000-example.apps.googleusercontent.com
```

Configure the development and production origins as authorized JavaScript origins in Google Cloud. Do not add a client secret to this repository or to any `VITE_` variable.

To enable Singapore-only location autocomplete, enable Maps JavaScript API and Places API (New), create a browser API key restricted to the approved websites and those two APIs, and set:

```text
VITE_GOOGLE_MAPS_API_KEY=your-restricted-browser-key
```

The editor waits for three characters, debounces searches, and keeps manual location entry available when no suggestion is selected or Google Places is unavailable. The key is public in the built JavaScript by design and must be protected with website/API restrictions, quotas, and billing alerts. Restart Vite after changing `.env.local`.

During local development, a Places loading or request failure is shown in the autocomplete panel and logged to the browser Console. The initial `maps/api/js` request and `gen_204?csp_test=true` probe only load and validate the Maps JavaScript runtime; successful typing subsequently sends a separate Places autocomplete request.

The frontend requests these scopes:

- `openid`, `email`, and `profile` to display the account avatar
- `calendar.calendarlist.readonly`
- `calendar.events`

The short-lived Google access token and its expiry are stored in `sessionStorage` so authorization survives a page refresh. They are cleared on sign-out, token expiry, or when the browser tab is closed. Loaded events, event drafts, extraction results, and screenshots remain memory-only. The last selected calendar ID is stored as a preference and revalidated after authorization.

## Commands

```bash
npm run dev       # development server
npm run build     # type check and production build
npm run lint      # lint source files
npm test          # run tests once
npm run test:watch
npm run preview   # preview production build
```

## Mock extraction scenarios

Selecting an image starts mock extraction immediately. Fixture filename conventions make scenarios deterministic:

- A filename containing `partial` returns missing fields and warnings.
- A filename containing `ambiguous` returns low-confidence date/time warnings.
- A filename containing `fail` or `unreadable` returns an extraction error.
- Other filenames select a complete or representative scenario deterministically.

The extraction service boundary is intentionally separate from the event editor so a future `zhenwei-dev-api` adapter can replace the mock without changing the review workflow.

## MVP limitations

- Recurring event instances are displayed but read-only in this MVP.
- The selected calendar is fixed while an editor is open.
- Event deletion, attendees, recurrence editing, and automatic duplicate matching are not implemented.
- Calendar defaults control reminders.
- The device/browser time zone is detected and shown as read-only.
- Terraform and AWS deployment are a later phase.
