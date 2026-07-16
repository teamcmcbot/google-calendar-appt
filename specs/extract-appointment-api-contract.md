# Extract Appointment Details API Contract

## 1. Contract identity

```text
Contract: extract-appointment-details
API version: 1.0
Method: POST
Path: /extract-appt-details-from-image
Dev base URL: API Gateway execute-api URL or https://api-dev.zhenwei.dev
Prod base URL: https://api.zhenwei.dev
```

The API returns a draft only. The caller must display it for review before creating or updating a calendar event.

## 2. Authentication

```http
Authorization: Bearer <GOOGLE_ID_TOKEN>
```

The token must have:

- Issuer `https://accounts.google.com` or Google's equivalent accepted issuer.
- Audience equal to the configured OAuth web client ID.
- Unexpired `exp`.
- Verified email claim when family email allow-listing is enabled.

The Google Calendar access token must not be sent to this API.

## 3. Request

### Headers

| Header | Required | Description |
| --- | --- | --- |
| `Authorization` | Yes | Google ID token. |
| `Content-Type` | Yes | `image/jpeg`, `image/png`, or `image/webp`. |
| `X-Client-Time-Zone` | Yes | IANA zone such as `Asia/Singapore`. |
| `X-Client-Locale` | No | BCP 47 locale, default `en-SG`. |
| `X-File-Name` | No | Sanitized diagnostic filename; never trusted or logged. |
| `X-Request-Id` | No | Caller UUID for correlation; server request ID remains authoritative. |

### Body

Raw binary bytes for exactly one image. API Gateway delivers them base64-encoded to Lambda proxy integration, but the browser sends ordinary binary bytes.

```http
POST /extract-appt-details-from-image HTTP/1.1
Host: api.zhenwei.dev
Authorization: Bearer eyJ...
Content-Type: image/jpeg
X-Client-Time-Zone: Asia/Singapore
X-Client-Locale: en-SG
Cache-Control: no-store

<binary JPEG bytes>
```

### Request limits

- Exactly one image.
- Maximum raw body: 4,000,000 bytes, configurable downward by environment.
- Maximum decoded pixels: 20 megapixels.
- Maximum dimension: 10,000 pixels before normalization.
- Animated/multi-frame images rejected.
- Empty body rejected.
- MIME header must agree with detected signature.

## 4. Success response

Status: `200 OK`

Headers:

```http
Content-Type: application/json; charset=utf-8
Cache-Control: no-store
X-Content-Type-Options: nosniff
X-Request-Id: <request-id>
```

### Exact response shape

```ts
type ExtractAppointmentResponse = {
  apiVersion: "1.0";
  requestId: string;
  status: "complete" | "partial" | "ambiguous";
  appointment: {
    title: string | null;
    start: {
      date: string | null;       // YYYY-MM-DD
      time: string | null;       // HH:mm:ss, 24-hour local time
      timeZone: string;          // IANA zone
    };
    end: {
      date: string | null;       // usually start date
      time: string | null;       // null if not found
      timeZone: string;          // IANA zone
    };
    allDay: boolean;
    location: {
      sourceText: string | null;       // location wording transcribed from image
      primary: {
        sourceName: string | null;     // main venue as written/abbreviated in image
        sourceAddress: string | null;  // address explicitly visible in image
      };
      secondary: {
        building: string | null;       // only when distinct from primary venue
        block: string | null;
        level: string | null;
        unit: string | null;
        clinic: string | null;
        department: string | null;
        room: string | null;
        arrivalInstructions: string | null;
      };
    };
    description: string | null;
    referenceNumber: string | null;
    appointmentType: string | null;
  };
  confidence: {
    overall: number;             // 0.0–1.0
    title: number | null;
    date: number | null;
    startTime: number | null;
    endTime: number | null;
    location: number | null;
  };
  evidence: {
    dateText: string | null;      // short source fragment, not full OCR dump
    timeText: string | null;
    locationText: string | null;
  };
  warnings: Array<{
    code: WarningCode;
    field: string | null;
    message: string;
  }>;
  processing: {
    mode: "vision_only" | "textract_then_text" | "local_ocr_then_text";
    model: string;
    promptVersion: string;
    durationMs: number;
  };
};

type WarningCode =
  | "missing_title"
  | "missing_date"
  | "missing_start_time"
  | "missing_end_time"
  | "ambiguous_date"
  | "ambiguous_time"
  | "ambiguous_location"
  | "multiple_appointments"
  | "possible_cancellation"
  | "possible_reschedule"
  | "low_image_quality"
  | "unsupported_language"
  | "other";
```

### Field rules

- Unknown/ambiguous values are `null`, never empty strings.
- `timeZone` always contains the explicit image zone or validated `X-Client-Time-Zone` fallback.
- `end.date` and `end.time` are null when no end is found; frontend applies its default 60-minute duration and shows a warning.
- `allDay` is true only when the source explicitly represents an all-day appointment; missing time does not automatically mean all-day.
- The LLM extracts `sourceText`, `primary.sourceName`, `primary.sourceAddress`, and secondary wayfinding details. It must never invent a postal address or `placeId`.
- The Lambda does not call Google Places and does not return a canonical address or Place ID. It returns source-derived text only.
- `primary` is the venue that should be useful on a map, such as `Tan Tock Seng Hospital`. `secondary` contains directions inside that venue, such as `Level 2`, `Clinic B`, a department, unit, or room.
- After receiving the response, the browser queries the Singapore-scoped Places JavaScript API using `primary.sourceName`/`sourceAddress`, presents candidates, and requires the user to confirm one. Places failure never invalidates this extraction response; manual source text remains editable.
- Confidence values describe extraction certainty, not medical certainty.
- Evidence fields are short relevant fragments only and may be removed from UI after review.
- Provider raw responses and reasoning are never returned.

### Status rules

- `complete`: title, date, and start time present; no material ambiguity.
- `partial`: usable appointment but one or more noncritical fields missing, including end time/location.
- `ambiguous`: date/start time uncertain, multiple appointments, possible cancellation/reschedule conflict, or overall confidence below configured threshold.
- A readable image with no appointment is a `422`, not an ambiguous success.

### Complete example

```json
{
  "apiVersion": "1.0",
  "requestId": "c503b608-d364-47bd-a6ee-a63247c48d31",
  "status": "complete",
  "appointment": {
    "title": "ENT Audiometry Appointment",
    "start": {
      "date": "2026-08-10",
      "time": "14:25:00",
      "timeZone": "Asia/Singapore"
    },
    "end": {
      "date": "2026-08-10",
      "time": "15:25:00",
      "timeZone": "Asia/Singapore"
    },
    "allDay": false,
    "location": {
      "sourceText": "TTSH Medical Centre, Clinic 1B (ENT), Level 1",
      "primary": {
        "sourceName": "TTSH",
        "sourceAddress": null
      },
      "secondary": {
        "building": "TTSH Medical Centre",
        "block": null,
        "level": "Level 1",
        "unit": null,
        "clinic": "Clinic 1B",
        "department": "ENT",
        "room": null,
        "arrivalInstructions": "Please arrive 15 minutes early"
      }
    },
    "description": "Pure tone audiometry.",
    "referenceNumber": null,
    "appointmentType": "Audiometry"
  },
  "confidence": {
    "overall": 0.96,
    "title": 0.96,
    "date": 0.99,
    "startTime": 0.99,
    "endTime": 0.9,
    "location": 0.94
  },
  "evidence": {
    "dateText": "10 Aug 2026",
    "timeText": "2:25 PM",
    "locationText": "TTSH Medical Centre, Clinic 1B, Level 1"
  },
  "warnings": [],
  "processing": {
    "mode": "vision_only",
    "model": "provider/model-id",
    "promptVersion": "2026-07-16.1",
    "durationMs": 2840
  }
}
```

### Partial example

```json
{
  "apiVersion": "1.0",
  "requestId": "d5d909fc-a87e-469c-b50f-4100bc1c9ace",
  "status": "partial",
  "appointment": {
    "title": "Follow-up appointment",
    "start": { "date": "2026-07-20", "time": "09:30:00", "timeZone": "Asia/Singapore" },
    "end": { "date": null, "time": null, "timeZone": "Asia/Singapore" },
    "allDay": false,
    "location": {
      "sourceText": null,
      "primary": { "sourceName": null, "sourceAddress": null },
      "secondary": { "building": null, "block": null, "level": null, "unit": null, "clinic": null, "department": null, "room": null, "arrivalInstructions": null }
    },
    "description": "Bring the latest test results.",
    "referenceNumber": null,
    "appointmentType": "Follow-up"
  },
  "confidence": { "overall": 0.82, "title": 0.78, "date": 0.91, "startTime": 0.9, "endTime": null, "location": null },
  "evidence": { "dateText": "20/07/2026", "timeText": "9.30am", "locationText": null },
  "warnings": [
    { "code": "missing_end_time", "field": "appointment.end.time", "message": "No end time was visible; the app will propose its default duration." },
    { "code": "ambiguous_location", "field": "appointment.location", "message": "No clinic address was visible." }
  ],
  "processing": { "mode": "vision_only", "model": "provider/model-id", "promptVersion": "2026-07-16.1", "durationMs": 2310 }
}
```

## 5. Error response

All errors use:

```ts
type ApiErrorResponse = {
  apiVersion: "1.0";
  requestId: string;
  error: {
    code: ErrorCode;
    message: string;
    retryable: boolean;
    details?: Array<{
      field?: string;
      code: string;
      message: string;
    }>;
  };
};
```

Error codes/statuses:

| HTTP | Code | Retryable | Meaning |
| --- | --- | --- | --- |
| 400 | `invalid_request` | No | Missing/invalid headers or body. |
| 400 | `invalid_image` | No | Bytes cannot be decoded as the declared image type. |
| 401 | `unauthorized` | No | Missing, expired, or invalid Google ID token. |
| 403 | `forbidden` | No | Account/origin not allowed. |
| 405 | `method_not_allowed` | No | Non-POST method. |
| 413 | `image_too_large` | No | Byte or pixel limit exceeded. |
| 415 | `unsupported_media_type` | No | Unsupported MIME/image type. |
| 422 | `no_appointment_found` | No | Valid image, but no appointment details identified. |
| 422 | `unreadable_image` | No | Image quality insufficient for reliable extraction. |
| 429 | `rate_limited` | Yes | API/provider limit reached; include `Retry-After` when known. |
| 502 | `provider_error` | Usually yes | Provider rejected/failed after bounded retry. |
| 502 | `invalid_provider_response` | Yes | Provider output failed schema validation. |
| 504 | `provider_timeout` | Yes | Provider exceeded timeout. |
| 500 | `internal_error` | Yes | Unexpected server error. |

Example:

```json
{
  "apiVersion": "1.0",
  "requestId": "7a03748e-ce63-4669-a931-5635977fc9ad",
  "error": {
    "code": "unreadable_image",
    "message": "The image text was not clear enough to extract an appointment.",
    "retryable": false,
    "details": [
      {
        "field": "image",
        "code": "low_image_quality",
        "message": "Upload a clearer or more tightly cropped image."
      }
    ]
  }
}
```

Messages are safe for users and do not expose provider bodies, secrets, stack traces, prompt content, or authentication details.

## 6. CORS

Allowed origins are environment-specific. Production initially allows:

```text
https://appt.zhenwei.dev
```

Development may allow exact configured localhost origins.

Allowed methods/headers:

```text
Methods: POST, OPTIONS
Headers: authorization, content-type, x-client-time-zone, x-client-locale, x-file-name, x-request-id
Expose: x-request-id, retry-after
```

No wildcard origin with credentials or authorization.

## 7. Provider-internal schema

The model returns the `appointment`, `confidence`, `evidence`, and `warnings` portions only. The Lambda owns `apiVersion`, `requestId`, `status`, and `processing`. The Lambda must validate and reconstruct the public response rather than passing provider JSON through verbatim.

The provider's location fragment is reconstructed and normalized by Lambda before it becomes part of the public response:

```ts
type ProviderLocation = {
  sourceText: string | null;
  primary: {
    sourceName: string | null;
    sourceAddress: string | null;
  };
  secondary: {
    building: string | null;
    block: string | null;
    level: string | null;
    unit: string | null;
    clinic: string | null;
    department: string | null;
    room: string | null;
    arrivalInstructions: string | null;
  };
};
```

The schema contains no `resolvedName`, `formattedAddress`, `placeId`, `googleMapsUri`, or resolution result. Canonical place data is a separate, browser-owned, user-confirmed step and is not part of this API contract.

Additional provider fields are rejected or ignored according to strict-schema capability. Strings receive length limits and control-character normalization.

Suggested maxima:

- Title: 300 characters.
- Location fields: 500 characters each.
- Description: 4000 characters.
- Reference number: 200 characters.
- Warning count: 20.
- Warning message: 500 characters.
- Evidence fragment: 500 characters each.

## 8. Mapping to the reviewed draft and Google Calendar

The extraction response is not sent directly to Google Calendar. The React adapter first turns it into the existing editable `EventDraft`. After user review, `payloadFromDraft` sends the final event resource to Calendar.

### 8.1 Extraction to editor

```text
appointment.title                         -> draft.title
appointment.start.date                    -> draft.date
appointment.start.time                    -> draft.startTime
appointment.end.time                      -> draft.endTime
appointment.start.timeZone                -> draft.timeZone
primary sourceName/sourceAddress          -> draft.location and Places query
secondary fields + extracted notes        -> draft.description
warnings                                  -> extraction feedback
confidence                                -> low-confidence field indicators
```

Location composition:

1. Initially set the editable location to `primary.sourceName` plus `primary.sourceAddress`, or `sourceText` as a fallback.
2. Automatically query the browser Places autocomplete using the extracted primary venue and Singapore restrictions.
3. Present candidates and require explicit user selection. Never silently select the first result.
4. After selection, replace the editable location with the confirmed Places display name and formatted address, deduplicating repeated text. Example: `Tan Tock Seng Hospital, 11 Jln Tan Tock Seng, Singapore 308433`.
5. If Places is unavailable or no candidate is suitable, preserve the extracted text for manual editing.
6. Do not put clinic, level, block, unit, department, or room into the Calendar `location`; format non-null secondary values as readable description lines followed by the source description.

For the complete example, the editor draft becomes conceptually:

```json
{
  "title": "ENT Audiometry Appointment",
  "date": "2026-08-10",
  "startTime": "14:25",
  "endTime": "15:25",
  "timeZone": "Asia/Singapore",
  "allDay": false,
  "location": "Tan Tock Seng Hospital, 11 Jln Tan Tock Seng, Singapore 308433",
  "description": "Building: TTSH Medical Centre\nClinic: Clinic 1B\nDepartment: ENT\nLevel: Level 1\nArrival: Please arrive 15 minutes early\nAppointment type: Audiometry\n\nPure tone audiometry."
}
```

### 8.2 Editor to Google Calendar event

After review, the app maps that draft to `events.insert`/`events.patch`:

```json
{
  "summary": "ENT Audiometry Appointment",
  "location": "Tan Tock Seng Hospital, 11 Jln Tan Tock Seng, Singapore 308433",
  "description": "Building: TTSH Medical Centre\nClinic: Clinic 1B\nDepartment: ENT\nLevel: Level 1\nArrival: Please arrive 15 minutes early\nAppointment type: Audiometry\n\nPure tone audiometry.",
  "start": {
    "dateTime": "2026-08-10T14:25:00+08:00",
    "timeZone": "Asia/Singapore"
  },
  "end": {
    "dateTime": "2026-08-10T15:25:00+08:00",
    "timeZone": "Asia/Singapore"
  }
}
```

Google Calendar's event resource only exposes `location` as free-form text; it has no writable `placeId` field. Consequently, browser Places confirmation makes the text map-friendly but cannot contractually force Calendar to attach a specific internal Google Maps entity. A selected Place ID may remain transient browser state for review but is neither returned by this API nor sent as an invented Calendar property.

Rules:

- Returned non-null fields update the draft.
- Null fields never erase existing values while editing an event.
- Missing end time applies the frontend's 60-minute default and displays the server warning.
- Ambiguous status never blocks manual editing but must be visually prominent.
- No response triggers Calendar creation/update automatically.

## 9. Compatibility and versioning

- `apiVersion` changes only for breaking contract changes.
- Additive nullable response fields do not require a major version change.
- Clients must ignore unknown additive fields.
- Removing/renaming fields or changing semantics requires a new route or supported version negotiation.
- Prompt/model changes do not change `apiVersion`; they are observable through `promptVersion` and `model`.
