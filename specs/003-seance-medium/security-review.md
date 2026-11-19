# Security review: séance medium (T081)

Scope: `apps/api/medium/`, `apps/api/server/routes_medium.py`, the 429 handler in
`apps/api/server/errors.py`, and the web code in `apps/web/src/medium/` and
`SeanceBox.tsx`. Reviewed by reading the code against the checklist in
`.claude/rules/ecc/common/security.md`, not by a separate reviewer agent.

Result: **no CRITICAL or HIGH findings.** One hardening change was made; three items are
accepted risks.

## Checked and fine

| Concern | Where it is handled |
|---|---|
| Credentials never reach the browser, responses or logs | The SDK reads them from the environment; `_request.py` logs only the exception class name; `test_api_medium_secrets.py` sends dummy keys through every status and error path and checks bodies, headers and logs |
| Request text is never stored or logged | `telemetry.log_summon` takes no text; the secrets test checks the log and that errors never echo the request |
| Prompt injection | The request is wrapped in `<request>` tags and any such tags inside it are removed; the system text calls it untrusted; **every answer is checked** whatever the model was told, so nothing outside the pipe format can be run |
| Invented addresses / SSRF | A source URL must be written in the request or be in the vetted catalog (exact match); fetching still goes through the engine's guarded transport |
| AI text shown as markup | Names, descriptions, reasons and notes render as React text; `SeanceBox.test.tsx` feeds `<b>` and `<img onerror>` and checks no element appears |
| Input validation | Request 1–1,000 characters after trimming, unknown fields rejected, `exampleId` bounded; the existing 256 KB body limit applies |
| Rate limiting | `POST /summon` 5/minute, `GET /status` 60/minute, per client address; the AI is not contacted when limited |
| Cost bound | At most 2 provider calls per summon (SDK retries off), 30 s deadline, `max_tokens` 8,000, daily cap reserved before the first call |
| Regex safety | `extract_urls` runs on at most 1,000 characters with a linear pattern |
| Errors | Plain-English messages only; provider error text is never forwarded |

## Changed during the review

- **`exampleId` was unbounded** (up to the 256 KB body limit). It is now limited to 64
  characters, with a test.

## Accepted risks

1. **Per-visitor limits use the client address.** Behind a shared proxy every visitor can
   share one address, so one visitor's summons count against everyone's 5 per minute. This
   is how the run limit already works. Fix at deploy time by trusting the forwarded-for
   header from the platform proxy only.
2. **The daily cap and the "unreachable" window are per process.** With several instances
   the cap multiplies and each instance learns about an outage separately. The demo runs
   one small container (research R7).
3. **A failing provider call makes typed requests read as unreachable for 5 minutes**
   (spec decision), including a call that failed because of one odd request. Visitors cannot
   force a provider error on purpose beyond what any request does, a safety refusal is
   excluded, and examples keep working from saved answers, so this was accepted.
