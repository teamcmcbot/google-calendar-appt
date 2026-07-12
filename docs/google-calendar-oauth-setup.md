# Google Calendar OAuth Setup

This guide configures Google Cloud for the static React application in this repository. It enables users to connect a Google account and lets the browser read and modify events in a calendar selected by that user.

The application uses the Google Identity Services browser token model. It does not need a Google client secret, an OAuth callback endpoint, or backend access to Google Calendar.

Google occasionally changes labels and navigation in Cloud Console. The current OAuth configuration area is generally named **Google Auth Platform** and contains **Branding**, **Audience**, **Clients**, and **Data Access** pages.

## Prerequisites

- A Google account with permission to create or configure a Google Cloud project.
- The email addresses of family members who will test the application.
- Node.js and npm installed for local frontend development.
- The production origin when deployment begins. The planned origin is `https://appt.zhenwei.dev`.

## 1. Create or select a Google Cloud project

1. Open [Google Cloud Console](https://console.cloud.google.com/).
2. Open the project selector in the top navigation.
3. Select an existing project or choose **New project**.
4. Enter a descriptive name, such as `family-appointment-calendar`.
5. Select the appropriate organization and location if Google asks for them.
6. Create the project and ensure it is selected before continuing.

Record the project ID for your own reference. The project ID is not the OAuth client ID and is not used in `VITE_GOOGLE_CLIENT_ID`.

## 2. Enable the Google Calendar API

1. In Cloud Console, open **APIs & Services → Library**.
2. Search for **Google Calendar API**.
3. Open the Google Calendar API result.
4. Select **Enable**.

The frontend calls Calendar API v3 directly from the user's browser. Enabling the API does not grant the application access to any calendar; the user must still authorize the requested scopes.

Official reference: [Google Calendar API JavaScript quickstart](https://developers.google.com/workspace/calendar/api/quickstart/js).

## 3. Configure Google Auth Platform branding

Open **Google Auth Platform** in Cloud Console. If the project has no OAuth configuration yet, choose **Get started**.

Configure the application information:

- **App name:** `Appt.` or `Family Appointment Calendar`
- **User support email:** an email address you monitor
- **App logo:** optional for the initial private-family test
- **Application home page:** use `https://appt.zhenwei.dev` after it is deployed
- **Privacy policy:** optional while kept in testing if Google permits it; provide a real public page before a broader production launch
- **Terms of service:** optional for the private-family test
- **Authorized domains:** add `zhenwei.dev` before configuring production URLs
- **Developer contact email:** an email address you monitor for Google notices

The authorized domain is the registrable domain, `zhenwei.dev`, not the full `appt.zhenwei.dev` hostname.

Save the branding configuration.

## 4. Choose the audience and add family test users

Open **Google Auth Platform → Audience**.

For personal Gmail accounts or a family group outside one Google Workspace organization:

1. Choose **External** as the user type.
2. Keep the application in **Testing** status initially.
3. Under **Test users**, add every family member who should be able to connect.
4. Save the changes.

Only listed test users can authorize an external application while it remains in testing. A user must connect with the exact Google account email added here.

If every user belongs to the same Google Workspace organization and the project belongs to that organization, **Internal** may be available. Do not choose Internal if personal Gmail accounts need access.

For the initial private-family release, keep the application in testing. Do not select **Publish app** merely to bypass a missing test user. Publishing an application that requests Calendar scopes can introduce additional verification and policy requirements.

## 5. Configure Calendar scopes

Open **Google Auth Platform → Data Access** and add these scopes if the console asks you to declare them:

```text
openid
email
profile
https://www.googleapis.com/auth/calendar.calendarlist.readonly
https://www.googleapis.com/auth/calendar.events
```

Their purposes are:

| Scope                            | Frontend use                                                                   |
| -------------------------------- | ------------------------------------------------------------------------------ |
| `openid`, `email`, `profile`     | Load the connected account's basic profile and avatar for the sign-out control. |
| `calendar.calendarlist.readonly` | List calendars available to the authorized user and select writable calendars. |
| `calendar.events`                | Read events in the selected calendar and explicitly create or update events.   |

Do not request the broader `https://www.googleapis.com/auth/calendar` scope. The application does not need to create, delete, share, or manage calendars.

The frontend requests these scopes in [google-identity.ts](../application/src/google-identity.ts). If the source scope list changes, update the Google Auth Platform data-access configuration accordingly.

Official reference: [Google Calendar authorization scopes](https://developers.google.com/workspace/calendar/api/auth).

## 6. Create the OAuth web client

1. Open **Google Auth Platform → Clients**.
2. Choose **Create client**.
3. Select **Web application** as the application type.
4. Enter a name such as `Appt. web frontend`.
5. Add the authorized JavaScript origins described below.
6. Create the client.
7. Copy the resulting **Client ID**.

The client ID has a form similar to:

```text
123456789012-abcdefghijklmnopqrstuvwxyz.apps.googleusercontent.com
```

The console may also show a client secret. Do not copy the secret into this repository, a Vite environment variable, S3, CloudFront, or frontend code. Browser applications cannot keep a client secret confidential, and the Google Identity Services token client used here does not need it.

Official reference: [Obtain a Google API client ID](https://developers.google.com/identity/oauth2/web/guides/get-google-api-clientid).

## 7. Configure authorized JavaScript origins

Add each exact origin from which the application will run.

For local development, add:

```text
http://localhost:5173
http://127.0.0.1:5173
```

For the planned production deployment, add:

```text
https://appt.zhenwei.dev
```

An origin contains only the scheme, hostname, and optional port. Do not include:

- A trailing path such as `/calendar`
- Query parameters
- A trailing wildcard
- An S3 object path

Origins are exact. `http://localhost:5173` does not cover `http://127.0.0.1:5173`, a different port, or HTTPS.

### Redirect URIs

The application uses the Google Identity Services popup token flow and does not currently use an OAuth redirect endpoint. Leave **Authorized redirect URIs** empty unless Cloud Console explicitly requires a value or the frontend later adopts a redirect-based authorization flow.

Do not add `https://appt.zhenwei.dev` as a redirect URI simply because it is an authorized origin; these are different settings.

## 8. Add the client ID to the frontend

From the `application/` directory, create a local environment file from the provided example:

```bash
cp .env.example .env.local
```

Edit `.env.local`:

```text
VITE_GOOGLE_CLIENT_ID=123456789012-abcdefghijklmnopqrstuvwxyz.apps.googleusercontent.com
VITE_DEFAULT_TIME_ZONE=Asia/Singapore
VITE_EXTRACTION_MODE=mock
VITE_EXTRACTION_API_URL=
```

Restart the Vite development server after changing an environment variable:

```bash
npm run dev
```

Vite replaces `VITE_` variables at build time. The client ID is intentionally public and will appear in the compiled JavaScript. Do not place any secrets in a `VITE_` variable.

`.env.local` is ignored by Git and should not be committed. The placeholder-only `.env.example` should remain committed.

## 9. Test the connection locally

1. Start the frontend with `npm run dev` from `application/`.
2. Open the exact local URL configured as an authorized JavaScript origin.
3. Select **Connect Google Calendar**.
4. Choose a Google account that is listed under **Audience → Test users**.
5. Review and grant the Calendar permissions.
6. Confirm that the application displays calendars for which the account has `owner` or `writer` access.
7. Select a dedicated test calendar where possible.
8. Verify that its current-month events appear.
9. Create a temporary event, edit it, and confirm the changes in Google Calendar.

Use a dedicated test calendar during initial verification to avoid accidentally changing an important family event.

## 10. Configure the production build later

Before building for S3 and CloudFront:

1. Confirm `https://appt.zhenwei.dev` is an authorized JavaScript origin on the OAuth client.
2. Confirm `zhenwei.dev` is listed as an authorized domain in the branding configuration.
3. Provide `VITE_GOOGLE_CLIENT_ID` to the production build environment.
4. Build the application with `npm run build`.
5. Deploy the generated `application/dist/` files through the future Terraform/CloudFront workflow.
6. Test authorization again from the production hostname.

Do not use an S3 website endpoint as the public production origin if CloudFront and `appt.zhenwei.dev` are the intended user-facing URL.

## Troubleshooting

### `origin_mismatch` or authorization origin error

- Confirm the browser's address matches an authorized JavaScript origin exactly.
- Check the scheme, hostname, and port.
- Add both `localhost` and `127.0.0.1` if both are used.
- Restart the frontend after changing its client ID.
- Allow a few minutes for recent console changes to propagate.

### “Access blocked” or the app is unavailable to this user

- Confirm the OAuth application is in Testing.
- Add the user's exact Google account email under **Audience → Test users**.
- Confirm the user selected that same account in Google's account chooser.
- If the account is managed by a school or employer, its administrator may block third-party OAuth applications or Calendar scopes.

### Google Calendar API has not been used or is disabled

- Confirm the correct Cloud project is selected.
- Open **APIs & Services → Enabled APIs & services**.
- Enable **Google Calendar API** in that same project.
- Confirm the OAuth client ID also belongs to that project.

### The app connects but no calendars appear

- The MVP shows only calendars with `owner` or `writer` access.
- A calendar with only `reader` or `freeBusyReader` access is intentionally excluded.
- Confirm the calendar has been added to the authorized account's Google Calendar list.

### Permission or insufficient-scope errors

- Confirm both required scopes are present in the frontend and Google Auth Platform data-access configuration.
- Sign out and authorize again after changing scopes.
- Confirm the user granted all requested permissions.

### The consent screen says the app is unverified

An external application in testing may show development or verification-related messaging. Keep the user list restricted to the intended family test accounts. Before a broader public launch, review Google's current OAuth verification, privacy policy, and sensitive-scope requirements rather than publishing the app without preparation.

## Security checklist

- [ ] Google Calendar API is enabled in the same project as the OAuth client.
- [ ] Audience is External/Testing unless a suitable Workspace Internal audience applies.
- [ ] Only intended family accounts are test users.
- [ ] Only the basic profile scopes and two required Calendar scopes are requested.
- [ ] Local and production authorized JavaScript origins are exact.
- [ ] No client secret exists in frontend files or build settings.
- [ ] `.env.local` is not committed.
- [ ] A dedicated test calendar is used for initial create/update testing.
- [ ] The production hostname uses HTTPS.
