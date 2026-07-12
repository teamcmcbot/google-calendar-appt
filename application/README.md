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
