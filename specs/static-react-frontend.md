## Proposed architecture

```text
Static React app
S3 → CloudFront → appt.zhenwei.dev

Browser responsibilities:
- Google OAuth authorization
- List the user’s calendars
- Read events
- Find possible matching appointments
- Create or update events
- Keep the access token in tab-scoped `sessionStorage`; keep the appointment draft in memory

Backend responsibilities:
- Receive screenshot
- OCR / vision processing
- OpenRouter LLM extraction
- Return structured source appointment JSON, including separate main and sub-location text
- Do not call Google Places
- Do not access Google Calendar
- Do not retain the screenshot or extracted data
```

The Calendar access remains entirely between the user’s browser and Google.

```text
Browser ──OAuth──> Google
Browser ──Calendar REST API──> Google Calendar

Browser ──screenshot──> API Gateway ──> Lambda
                                      ├─ OCR / OpenRouter
                                      └─ structured source JSON response

Browser ──main venue text──> Google Places JavaScript API
Browser <──user-confirmed canonical name/address── Google Places JavaScript API
```

Google officially supports a browser token model where Google Identity Services issues an access token directly to frontend JavaScript. The browser can then use that token to call Google APIs. ([Google for Developers][1])

## Nothing needs to be hard-coded to one Google account

Your React bundle contains only your application’s public OAuth client ID:

```env
VITE_GOOGLE_CLIENT_ID=123456789.apps.googleusercontent.com
```

The client ID identifies **your application**, not a specific user.

When someone opens `appt.zhenwei.dev`:

1. The static application loads.
2. They click **Connect Google Calendar**.
3. Google shows the account chooser.
4. They select their own Google account.
5. They grant your application Calendar permission.
6. Google returns an access token for that account.
7. Your browser calls `calendarList.list`.
8. The application displays calendars accessible to that account.
9. The user chooses the destination calendar.
10. The browser creates or updates an event in that calendar.

The Calendar API supports listing the calendars on the currently authorised user’s calendar list. ([Google for Developers][2])

There is no need to preconfigure:

```text
test@gmail.com
Demo Family
specific calendar ID
```

## Calendar selection

After authorization, the browser can call:

```http
GET https://www.googleapis.com/calendar/v3/users/me/calendarList
Authorization: Bearer ACCESS_TOKEN
```

The response contains calendars available to that user, for example:

```json
{
  "items": [
    {
      "id": "test@gmail.com",
      "summary": "John Doe",
      "primary": true,
      "accessRole": "owner"
    },
    {
      "id": "family-calendar-id@group.calendar.google.com",
      "summary": "My Family",
      "accessRole": "writer"
    },
    {
      "id": "holidays@group.v.calendar.google.com",
      "summary": "Holidays in Singapore",
      "accessRole": "reader"
    }
  ]
}
```

Your UI should filter calendars by `accessRole` so the user cannot choose a read-only calendar for event creation.

Suitable roles for creating events are normally:

```text
owner
writer
```

You can then save the selected calendar ID as a convenience preference:

```json
{
  "selectedCalendarId": "family-calendar-id@group.calendar.google.com"
}
```

This ID can be stored in `localStorage`, because it is merely a preference. On the next visit, check whether that calendar still appears in the authorised user’s calendar list before using it.

The special Calendar ID `primary` can also refer to the currently authorised user’s primary calendar, but it would not identify a separate shared family calendar. ([Google for Developers][3])

## Google access token storage

Keep the short-lived access token and expiry in tab-scoped `sessionStorage` so authorization survives a page refresh:

```ts
type AuthSession = {
  accessToken: string;
  expiresAt: number;
};

const session: AuthSession = { accessToken, expiresAt };
sessionStorage.setItem("appt:google-auth-session", JSON.stringify(session));
```

Do not put it in durable or server-side storage:

```text
localStorage
IndexedDB
session cookies
Lambda
CloudWatch logs
```

Google’s browser token model is specifically designed around obtaining a token at page load or following a user gesture, rather than relying on a token permanently stored by the browser. ([Google for Developers][4])

On reload, restore the token only if its recorded expiry is still valid. Remove it on sign-out, authorization failure, or expiry. Closing the tab clears `sessionStorage` and requires authorization again.

## You might not need Google “sign-in” separately

There are two separate Google capabilities:

1. **Authentication:** identify the person using an ID token.
2. **Authorization:** obtain an access token for Calendar API access.

For this app, you may not need a separate “Sign in with Google” account system at all.

You can present:

```text
Connect Google Calendar
```

and use Google Identity Services’ OAuth token client directly. Once the user grants permission, the resulting access token lets you call Calendar APIs on their behalf. Google explicitly separates identity sign-in from authorization to access user data. ([Google for Developers][1])

A separate sign-in flow becomes useful only when you need things such as:

- User accounts in your own database
- Account-specific server-side storage
- Server-side access control
- User profiles independent of Calendar authorization

You do not currently need those.

## Browser workflow after screenshot processing

A practical user flow would be:

```text
1. Open appt.zhenwei.dev
2. Connect Google Calendar
3. Select destination calendar
4. Upload or paste screenshot
5. Browser sends screenshot to Lambda
6. Lambda returns extracted appointment JSON with raw/main/sub-location text
7. Browser queries Google Places for the extracted main venue
8. User confirms a location candidate or keeps/edits the extracted text
9. React displays the complete editable review screen
10. User chooses Create or Update
11. Browser calls Google Calendar directly
12. Clear screenshot and appointment draft from memory
```

For example, Lambda returns:

```json
{
  "title": "ENT Audiometry Appointment",
  "start": "2026-07-10T14:25:00+08:00",
  "end": "2026-07-10T14:40:00+08:00",
  "timezone": "Asia/Singapore",
  "primaryLocation": {
    "sourceName": "TTSH",
    "sourceAddress": null
  },
  "secondaryLocation": {
    "level": "Level 1",
    "clinic": "Clinic 1B (ENT)"
  },
  "description": "TTSH AUD pure tone Audiometry\nAUDIO OA",
  "confidence": {
    "dateTime": 0.99,
    "primaryLocation": 0.97
  }
}
```

The React app uses `primaryLocation.sourceName` as a Places autocomplete query. After the user confirms a result, it composes the canonical name/address into the editable Calendar location. Creating an event uses the Calendar `events.insert` operation. ([Google for Developers][5])

## Suggested separation of responsibility

### Lambda should do

- Validate image type and size.
- Strip or avoid relying on image metadata.
- Run OCR or send the image to a vision-capable model.
- Convert unstructured information into strict JSON.
- Separate the main map-searchable venue from building, clinic, level, department, room, and arrival instructions.
- Return confidence values and warnings.
- Delete temporary image data immediately after processing.

### Lambda should not do

- Receive the Google Calendar access token.
- Read the user’s calendars.
- Store calendar IDs.
- Create or update events.
- Keep appointment history.
- Persist screenshots.
- Call Google Places or store a Google Maps API key.
- Decide silently which existing event to overwrite.

### React should do

- Request Google Calendar authorization.
- List writable calendars.
- Remember the selected calendar locally.
- Upload the screenshot.
- Display and allow editing of extracted fields.
- Query Google Places in the browser after extraction and require user confirmation before replacing the extracted location with a canonical address.
- Put internal building/clinic/level/room details in the editable description rather than the Calendar location.
- Search the selected calendar around the appointment date.
- Ask the user before an ambiguous update.
- Create or update the selected event.
- Clear sensitive temporary state.

This keeps your backend effectively stateless.

## Suggested OAuth scopes

There is one subtle issue: creating events and listing calendars require relevant scopes.

To list calendars, Google documents scopes including:

```text
https://www.googleapis.com/auth/calendar.calendarlist.readonly
```

To read and modify events, you can request:

```text
https://www.googleapis.com/auth/calendar.events
```

Google recommends using the narrowest scopes appropriate to the application. ([Google for Developers][6])

A likely initial scope set is:

```ts
const scopes = [
  "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
  "https://www.googleapis.com/auth/calendar.events",
].join(" ");
```

This lets you:

- List the user’s available calendars.
- Read events for duplicate matching.
- Create and modify events.
- Avoid asking for broader calendar-management access.

You should verify the exact scope combination during implementation because Google may evaluate the permissions and consent wording together.

## Example frontend authorization setup

Conceptually:

```ts
const tokenClient = google.accounts.oauth2.initTokenClient({
  client_id: import.meta.env.VITE_GOOGLE_CLIENT_ID,
  scope: [
    "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
    "https://www.googleapis.com/auth/calendar.events",
  ].join(" "),
  callback: async (response) => {
    if (response.error || !response.access_token) {
      throw new Error(response.error ?? "Google authorization failed");
    }

    authStore.setToken({
      accessToken: response.access_token,
      expiresAt: Date.now() + response.expires_in * 1000,
    });

    await loadWritableCalendars();
  },
});
```

Then list calendars:

```ts
async function loadCalendars(accessToken: string) {
  const response = await fetch(
    "https://www.googleapis.com/calendar/v3/users/me/calendarList",
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  );

  if (!response.ok) {
    throw new Error(`Unable to load calendars: ${response.status}`);
  }

  const result = await response.json();

  return result.items.filter(
    (calendar: { accessRole: string }) =>
      calendar.accessRole === "owner" || calendar.accessRole === "writer",
  );
}
```

The Calendar API is RESTful, so calling it using browser `fetch` is valid; using Google’s Calendar client library is optional. ([Google for Developers][7])

## Local storage recommendations

Store only durable preferences:

```json
{
  "selectedCalendarId": "...",
  "defaultDurationMinutes": 30,
  "defaultTimeZone": "Asia/Singapore",
  "defaultReminderMinutes": 10
}
```

Do not store by default:

- Screenshot images
- Extracted medical details
- Calendar event contents
- OAuth access token in `localStorage` or IndexedDB; the short-lived token is stored only in `sessionStorage`
- OpenRouter response
- Full appointment history

The selected calendar ID should be namespaced by the authorised Google account where possible. Otherwise, one family member using the same browser could inherit another account’s calendar choice.

For example:

```text
appt:selected-calendar:<google-user-id>
```

Obtaining a stable Google user ID would require authentication/profile identity information. A simpler first version is to clear the stored calendar selection whenever the Google account changes, or revalidate the stored ID against the newly returned calendar list.

## Protecting the OCR Lambda

Although the Calendar side needs no backend credentials, the screenshot endpoint still needs protection. Otherwise, anyone discovering the endpoint could consume your OpenRouter quota.

Your options are:

### Basic first version

- Strict CORS allowing only `https://appt.zhenwei.dev`
- API Gateway throttling
- Lambda request-size limit
- AWS WAF rate rules
- OpenRouter spending limits
- No request or response body logging

CORS alone is not authentication; non-browser clients can ignore it.

### Better reusable design

Have the React app obtain a Google ID token through Sign in with Google, then send that ID token to Lambda:

```http
Authorization: Bearer GOOGLE_ID_TOKEN
```

Lambda validates:

- Token signature
- Issuer
- Audience equals your Google client ID
- Token has not expired

You can then allow any valid Google user, or restrict access to approved email addresses. This adds authentication to the OCR endpoint without storing your own users or passwords.

However, that means using both:

```text
Google authentication → protects your Lambda
Google Calendar authorization → accesses the user’s calendar
```

They remain separate operations.

### Another lightweight alternative

Use Amazon Cognito or CloudFront access control, but that adds more infrastructure and another login flow. Google identity is likely the smoother choice because users are already authorising Google Calendar.

## One privacy consideration

Your Lambda sends screenshot contents to OpenRouter and potentially an OCR provider. Calendar data may stay browser-only, but the screenshot can still contain sensitive medical information.

The interface should make this explicit before upload:

```text
This screenshot will be sent to the appointment-extraction service
and its configured AI provider. The image is processed temporarily
and is not retained by this application.
```

Your implementation should also ensure:

- API Gateway execution logging does not capture request bodies.
- Lambda does not log the image or extracted medical text.
- No S3 persistence unless explicitly needed.
- OpenRouter provider/privacy configuration is reviewed.
- Error tracking does not include request payloads.
- The screenshot is released from React memory after processing.

## Overall verdict

Your preferred architecture is valid:

```text
Reusable static application
+ user-specific browser OAuth
+ dynamic calendar selection
+ direct browser-to-Calendar API calls
+ stateless image-processing Lambda
```

It is not tied to your account, and each user works with whichever writable calendars their Google account can access.

The main trade-off is that Calendar authorization remains tab-session-oriented. A refresh restores an unexpired token from `sessionStorage`, while closing the tab or reaching token expiry requires authorization again. This avoids storing long-lived Google credentials on a backend.

[1]: https://developers.google.com/identity/oauth2/web/guides/overview?utm_source=chatgpt.com "Authorizing for Web | Web guides"
[2]: https://developers.google.com/workspace/calendar/api/v3/reference/calendarList/list?utm_source=chatgpt.com "CalendarList: list | Google Calendar"
[3]: https://developers.google.com/workspace/calendar/api/v3/reference/calendarList/get?utm_source=chatgpt.com "CalendarList: get | Google Calendar"
[4]: https://developers.google.com/identity/oauth2/web/guides/use-token-model?utm_source=chatgpt.com "Use the token model | Web guides"
[5]: https://developers.google.com/workspace/calendar/api/guides/create-events?utm_source=chatgpt.com "Create events | Google Calendar"
[6]: https://developers.google.com/workspace/calendar/api/auth?utm_source=chatgpt.com "Choose Google Calendar API scopes"
[7]: https://developers.google.com/workspace/calendar/api/guides/overview?utm_source=chatgpt.com "Google Calendar API overview"
