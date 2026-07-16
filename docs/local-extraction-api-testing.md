# Local Appointment Extraction and Prompt Evaluation

## Purpose

The image-extraction service must be runnable and measurable locally before API Gateway, Lambda, Terraform, or any AWS deployment is implemented.

The backend code will live in [`teamcmcbot/zhenwei-dev-api`](https://github.com/teamcmcbot/zhenwei-dev-api). This frontend repository currently contains evaluation images in `sample/` (singular). Those images can be supplied to the backend's local runner by path; they do not need to be copied into backend source code or uploaded to AWS.

Local execution still sends an image to the configured LLM provider when real-provider mode is used. It is local with respect to Python/Lambda/AWS, not offline. No Google Places call is made by the Python service.

## Architecture under test

```text
sample image on local disk
    |
    v
Python image validation/normalization
    |
    v
versioned prompt + strict response schema
    |
    v
vision-capable LLM through OpenRouter
    |
    v
validated source extraction JSON
    |
    +--> local JSON output and evaluation report
    |
    `--> later: same core called by Lambda handler

Browser-only follow-up, outside this Python test:
source main venue -> Places candidates -> user confirms -> canonical address
```

The Python result contains source-derived location text only:

```json
{
  "sourceText": "TTSH Medical Centre, Level 2, Clinic B",
  "primary": {
    "sourceName": "TTSH",
    "sourceAddress": null
  },
  "secondary": {
    "building": "Medical Centre",
    "block": null,
    "level": "Level 2",
    "unit": null,
    "clinic": "Clinic B",
    "department": null,
    "room": null,
    "arrivalInstructions": null
  }
}
```

It must not return a Google Place ID, Maps URL, or an address inferred from model memory.

## Required backend code boundary

The eventual Lambda handler must be a thin transport adapter. Core extraction behavior must not depend on an API Gateway event, Lambda context, SSM, or AWS credentials.

Target layout in `zhenwei-dev-api`:

```text
services/extract-appt-details-from-image/
  README.md
  requirements.txt
  requirements-dev.txt
  .env.example
  src/
    handler.py                 # API Gateway/Lambda adapter only
    extraction_service.py      # reusable orchestration entry point
    image_validation.py
    openrouter_adapter.py
    prompt.py
    response_schema.py
    validators.py
  prompts/
    system-prompt.txt
    response-schema.json
    prompt-config.json
  tools/
    extract_local.py           # one image or directory
    evaluate_samples.py        # compare results with expected fixtures
  tests/
    fixtures/
    test_extraction_service.py
    test_handler.py
    test_image_validation.py
    test_openrouter_adapter.py
    test_response_schema.py
  eval/
    expected/                  # sanitized/reviewed expected JSON
    reports/                   # generated; normally gitignored
```

The reusable entry point should conceptually be:

```python
def extract_appointment(
    image_bytes: bytes,
    *,
    content_type: str,
    client_time_zone: str,
    client_locale: str,
    current_local_date: str,
    provider: VisionProvider,
    prompt_config: PromptConfig,
) -> ExtractAppointmentResponse:
    ...
```

Both `handler.py` and `tools/extract_local.py` call this function. Tests inject a fake provider. The real local runner injects the OpenRouter adapter.

## Target local setup

These commands describe the interface to implement in the backend repository:

```bash
cd zhenwei-dev-api/services/extract-appt-details-from-image
python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
python -m pip install -r requirements-dev.txt
cp .env.example .env.local
```

`.env.local` should contain local-only values and must be gitignored:

```text
OPENROUTER_API_KEY=replace-me
EXTRACTION_PRIMARY_MODEL=provider/model-id
EXTRACTION_FALLBACK_MODEL=provider/model-id
EXTRACTION_PROMPT_PATH=prompts/system-prompt.txt
EXTRACTION_SCHEMA_PATH=prompts/response-schema.json
EXTRACTION_PROMPT_VERSION=local-v1
OPENROUTER_ZDR_REQUIRED=true
OPENROUTER_DATA_COLLECTION=deny
```

There is intentionally no Google Maps/Places key.

## Single-image execution

The target command for inspecting one sample should be:

```bash
python -m tools.extract_local \
  --image /path/to/google-calendar-appt/sample/IMG_6349.jpg \
  --time-zone Asia/Singapore \
  --locale en-SG \
  --current-date 2026-07-16 \
  --pretty
```

The command should:

1. Read and validate the image locally.
2. Normalize it using the same code as Lambda.
3. Call the selected real provider once.
4. Validate the result against the same response schema as Lambda.
5. Print only the normalized public extraction JSON to stdout.
6. Send diagnostics such as model, prompt version, tokens, latency, and estimated cost to stderr or a separate report.
7. Never print the API key, request headers, base64 image, or provider authorization details.

Optional output file:

```bash
python -m tools.extract_local \
  --image /path/to/google-calendar-appt/sample/IMG_6349.jpg \
  --output /tmp/IMG_6349.actual.json
```

## Directory evaluation

The target batch command should be:

```bash
python -m tools.evaluate_samples \
  --samples /path/to/google-calendar-appt/sample \
  --expected eval/expected \
  --report eval/reports/local-v1.json \
  --prompt-version local-v1
```

Each expected fixture uses the image stem:

```text
sample/IMG_6349.jpg
eval/expected/IMG_6349.json
```

An expected fixture should contain the reviewed ground truth and optional notes, not a copied model response:

```json
{
  "expected": {
    "title": "Audiology Appointment",
    "startDate": "2026-08-10",
    "startTime": "14:25:00",
    "endTime": null,
    "primaryLocation": "TTSH",
    "building": "Medical Centre",
    "level": "Level 1",
    "clinic": "Clinic 1B",
    "department": "ENT"
  },
  "acceptableAlternatives": {
    "title": ["ENT Audiometry Appointment"]
  },
  "notes": "End time is not visible and must remain null."
}
```

## Evaluation metrics

The report should include both per-image results and aggregate metrics:

- Exact date accuracy.
- Exact start-time and AM/PM accuracy.
- End-time null correctness when no end is visible.
- Title semantic match.
- Main venue extraction accuracy.
- Main versus sub-location separation accuracy.
- Reference-number accuracy.
- Cancellation/reschedule/multiple-appointment warning accuracy.
- Hallucinated non-null field count.
- Valid-schema rate.
- Provider retry count.
- Latency.
- Input/output tokens and estimated cost.

Critical fields must use exact comparison after normalization. Descriptive fields may use reviewed acceptable alternatives. A generic LLM-as-judge must not be the only evaluator for dates, times, reference numbers, or hallucination checks.

## Prompt iteration workflow

1. Review each sample and create expected fixtures before reading the candidate model output where practical.
2. Run a baseline prompt/model across the entire set.
3. Inspect failures by category rather than patching for one filename.
4. Update the system prompt and increment `promptVersion`.
5. Re-run the full set, not only failed images.
6. Compare the new report with the previous report.
7. Reject a prompt that improves one case by regressing critical date/time or hallucination metrics elsewhere.
8. Commit the prompt, schema, expected sanitized fixtures, and a summarized benchmark report together.

Do not add image-specific instructions, filenames, or expected answers to the prompt. The sample set is an evaluation suite, not few-shot context sent to the model.

## Test layers before AWS

### Offline unit and contract tests

Run without network access or provider credentials:

```bash
pytest
```

Use fake provider responses to cover valid, partial, ambiguous, malformed, timeout, rate-limit, and schema-invalid cases. These tests must also confirm that logs never contain image bytes, base64 data, appointment text, or secrets.

### Opt-in real-provider evaluation

Real calls must require an explicit flag or command and a configured API key. They should never run as part of an ordinary unit-test command or CI pull request by default.

### Local Lambda-envelope test

After the pure core is stable, invoke `handler.lambda_handler` locally with a checked-in synthetic API Gateway v2 fixture containing a small base64 test image. This verifies binary decoding, headers, response encoding, CORS, and error mapping without AWS.

AWS SAM may be added later for runtime parity, but it is not required to validate extraction quality. The pure Python CLI is the primary prompt/model development loop.

## Privacy requirements for `sample/`

Appointment screenshots may contain health and identity information.

- Confirm whether each existing image is synthetic, sanitized, or authorized for provider processing.
- Do not commit real patient images to a public repository.
- Keep sensitive local samples ignored by Git and outside generated reports.
- Do not embed images or extracted personal details in test failure output, CI artifacts, or CloudWatch.
- Expected fixtures committed publicly must be synthetic or thoroughly de-identified.
- Generated reports containing extracted text should be gitignored unless sanitized.
- Provider data-retention and training controls must be enforced for every real evaluation call.

## Gate before AWS implementation

Do not begin Terraform/API Gateway deployment until:

- The pure extraction core and local CLI use the exact production schema.
- All offline unit/contract tests pass.
- Every approved sample has reviewed expected values.
- At least one primary and one fallback model have been compared.
- Critical accuracy and hallucination thresholds in the implementation plan are met or consciously revised.
- Prompt version, model identifier, latency, tokens, and cost are present in reports.
- No sample, result, or secret is logged unexpectedly.
- The frontend mapping contract and browser Places handoff are verified against saved JSON fixtures.

Only after this gate should the same extraction core be packaged for Lambda and connected to SSM, API Gateway, and Terraform.
