# google-calendar-appt

Mobile-first family appointment calendar app that turns screenshots into reviewed Google Calendar updates.

## Goal

This repository owns the frontend application and the frontend hosting infrastructure for `appt.zhenwei.dev`.

The product goal is to help manage the shared Google Calendar for medical appointments, especially from screenshots captured on a phone. The intended pipeline is:

1. Authenticate/Authorize to Google account
2. Selects default calendar to update to
3. upload a screenshot from mobile
4. Extract structured appointment text with a vision-capable LLM through an API implemented in `zhenwei-dev-api`.
5. Return the extracted main venue and internal sub-location without calling Google Places from Lambda.
6. Resolve the main venue in the browser with Google Places and let the user confirm a candidate.
7. Create or update the target Google Calendar event only after explicit user review.

## Repository responsibilities

- `application/`: React + Vite frontend
- `specs/`: product requirements, architecture, API contract, and implementation plan
- `terraform/`: frontend hosting infrastructure for `appt.zhenwei.dev`
- `insomnia/`: API request collections for manual testing
- `sample/`: local evaluation images for prompt/model experiments; treat these as sensitive unless explicitly sanitized

## Cross-repo boundary

This repo does not own the backend API implementation. AWS API Gateway, Lambda, OpenRouter integration, and backend secrets live in the separate `zhenwei-dev-api` repository. Google Calendar and Google Places calls remain in this browser application; the Lambda does not receive Calendar tokens and does not require a Google Maps/Places key.

The backend must be runnable locally before any AWS deployment. The intended CLI/evaluation workflow and the use of this repository's `sample/` images are defined in `docs/local-extraction-api-testing.md`.
