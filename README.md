# google-calendar-appt

Mobile-first family appointment calendar app that turns screenshots into reviewed Google Calendar updates.

## Goal

This repository owns the frontend application and the frontend hosting infrastructure for `appt.zhenwei.dev`.

The product goal is to help manage the shared Google Calendar for medical appointments, especially from screenshots captured on a phone. The intended pipeline is:

1. Authenticate/Authorize to Google account
2. Selects default calendar to update to
3. upload a screenshot from mobile
4. extract appointment details with OCR and OpenRouter (The API endpoint will be created in `zhenwei-dev-api` repo)
5. normalize the hospital address with Google Places
6. Returns best-effort details for google caldendar event
7. create or update the target Google Calendar event after explicit user review

## Repository responsibilities

- `application/`: React + Vite frontend
- `specs/`: product requirements, architecture, API contract, and implementation plan
- `terraform/`: frontend hosting infrastructure for `appt.zhenwei.dev`
- `insomnia/`: API request collections for manual testing

## Cross-repo boundary

This repo does not own the backend API implementation. The AWS API Gateway, Lambda services, secrets, and Google integration should live in the separate `zhenwei-dev-api` repository.
