# Unsaid

A small mobile app that turns a difficult draft (or just an intent) into **one** message you can send as-is. No chatbot, no threads, no follow-up questions, no alternatives — one request, one response.

Pick quick options or describe your own in a few words: **Custom** for the situation, **Other** for the relationship, and **Custom** for the tone. Custom text is sent to the model as context and saved with the message in local history.

The React Native app never calls an LLM directly. It sends one JSON request to a thin Express proxy that uses the official `@google/genai` SDK with a single-field JSON schema (`{ message: string }`).

## What's where

| Path | Purpose |
| --- | --- |
| `src/app/` | Expo Router screens: Compose, Result, History, Settings |
| `src/lib/` | API client, on-device SQLite history, optional user Gemini key |
| `src/context/` | In-memory state for the result screen |
| `shared/validation.ts` | Input validation shared by app and server |
| `server/` | Framework-agnostic `Request → Response` handler, services, prompts, Express dev server |
| `api/rewrite.ts` | Vercel function entry point (`POST /api/rewrite`) |
| `tests/` | Unit tests and a mocked integration test |

## Requirements

- Node 26 Active LTS (see `.nvmrc`) and pnpm 12 (`@google/genai` 3.x requires Node 22+)
- Expo SDK 58 (this repo pins `expo ~58.1.0`)
- A Google Gemini API key on the server, or a user-supplied key in the mobile app

## Setup

```bash
pnpm install
cp .env.example .env
```

Fill in `.env` with your server-side Gemini key. The app reads `EXPO_PUBLIC_*` values from the same file through Expo's env handling.

### Environment variables

| Variable | Required | Description |
| --- | --- | --- |
| `GEMINI_API_KEY` | recommended | Server-only Gemini API key used by `@google/genai` |
| `GOOGLE_GENERATIVE_AI_API_KEY` | no | Legacy alias for the server key; `GEMINI_API_KEY` wins |
| `UNSAID_MODEL` | no | Primary model, default `google:gemini-3.5-flash` |
| `UNSAID_FALLBACK_MODELS` | no | Comma-separated fallbacks, default `google:gemini-3.8-flash` |
| `UNSAID_TIMEOUT_MS` | no | Per-model timeout, default `15000` |
| `UNSAID_RATE_LIMIT_MAX` | no | Requests per window, default `10` |
| `UNSAID_RATE_LIMIT_WINDOW_MS` | no | Window length in ms, default `600000` (10 minutes) |
| `UNSAID_ALLOWED_ORIGIN` | no | Comma-separated CORS origins, default `*` |
| `PORT` | no | Local Express dev server port, default `3000` |
| `EXPO_PUBLIC_API_BASE_URL` | no | Public proxy base URL; when set, it overrides the automatic dev/production fallback described below |

Never put a Gemini key in an `EXPO_PUBLIC_` variable.

## Models and fallback

The default chain is:

1. `google:gemini-3.5-flash`
2. `google:gemini-3.8-flash`

The optional `google:` prefix is stripped before the model id is passed to `@google/genai`. Fallbacks are attempted only for transient provider failures (503/504/529, overload, timeout); other errors fail fast. Since both models use the same Google provider and key, the fallback protects against an individual model being unavailable or slow — not against a Google-wide outage or an invalid key.

## Bring your own Gemini key (BYOK)

Users can optionally paste their own Gemini API key in **Settings** on iOS/Android. It is stored with `expo-secure-store` (Keychain/Keystore) and sent to the proxy in the `X-User-Gemini-Key` header for that user's requests. When present, it replaces the server key for the whole model chain.

- Create a key at https://aistudio.google.com/apikey.
- Google Sign-In does **not** create a Gemini API key. OAuth would require a Google Cloud project, consent screen, IAM permissions, and access tokens; it is not a simple login flow.
- BYOK is hidden on web because `expo-secure-store` does not support web.
- The proxy never logs the key, the draft, the intent, or the generated message.

If the user key is rejected, the app shows a friendly message asking them to check it in Settings.

## Run locally

Terminal 1 — Express proxy:

```bash
pnpm server
```

Terminal 2 — Expo:

```bash
pnpm start
```

Then open iOS/Android with Expo Go or a development build, or press `w` for web.

`EXPO_PUBLIC_API_BASE_URL` is optional. When set, it always wins. When it is not set, the app resolves the proxy automatically:

- iOS/Android dev builds use the dev server's LAN host on port `3000`, so a physical phone works without extra setup.
- Simulators fall back to `http://localhost:3000`.
- Expo web dev uses the browser host on port `3000`; a deployed web build calls its own origin.

Packaged native apps do not have a dev server host, so set `EXPO_PUBLIC_API_BASE_URL` to the deployed proxy URL before building them. If your proxy runs somewhere non-standard in development, set it explicitly too, for example:

```text
EXPO_PUBLIC_API_BASE_URL=http://192.168.1.10:3000
```

Restart Expo after changing env values.

## Deploy the proxy

`api/rewrite.ts` is a Vercel function using the Web `Request`/`Response` API. Deploy the repository to Vercel and set the same server variables (except `PORT`) in the project's Environment Variables. Set `EXPO_PUBLIC_API_BASE_URL` to the deployment URL before building native apps; it is optional when the web app is hosted on the same origin as the function.

The rate limiter is in-memory, which suits local use and a single instance. For multiple serverless instances, replace `server/lib/rate-limit.ts` with a shared store (for example Upstash Redis).

## API contract

`POST /api/rewrite`

```json
{
  "scenario": "decline | boundary | disappointment | custom",
  "customScenario": "required when scenario is custom, max 120 chars",
  "relationship": "colleague | family | friend | partner | other",
  "customRelationship": "required when relationship is other, max 80 chars",
  "tone": "gentle | neutral | firm | custom",
  "customTone": "required when tone is custom, max 80 chars",
  "draft": "optional text, max 2000 chars",
  "intent": "optional text, max 2000 chars"
}
```

At least one of `draft`/`intent` is required. `tone` defaults to `neutral`. Custom text fields are ignored unless their matching option is selected.

Headers:

- `X-Device-Id` — generated on-device, used for rate limiting; the server falls back to IP
- `X-User-Gemini-Key` — optional user-supplied Gemini key (BYOK)

Success: `200 { "message": "..." }`

Errors:

- `400 VALIDATION_ERROR` with `{ error: { code, message, fields } }`
- `429 RATE_LIMITED` with `Retry-After` header
- `502 GENERATION_FAILED` — the whole model chain failed
- `405 METHOD_NOT_ALLOWED`, `413 PAYLOAD_TOO_LARGE`, `400 INVALID_JSON`

Error responses contain friendly text and never include provider details, keys, or message content. The app distinguishes validation errors, rate limits (including `Retry-After`), oversized requests, rejected BYOK keys, generation failures, timeouts, and network failures instead of showing one generic connection error.

## Privacy

- No accounts and no analytics.
- Drafts, intents, and results are stored only in local SQLite on the device; history can be deleted per message or all at once.
- By default, API keys stay on the server. If the user adds one, it is stored encrypted on-device and sent to the proxy per request.
- Message content and keys are never logged by the app or the proxy. The proxy logs only an error class and status code on failure.
- A random anonymous device id is stored locally solely for rate limiting.

## Commands

```bash
pnpm start          # Expo dev server
pnpm ios            # iOS simulator
pnpm android        # Android emulator
pnpm web            # browser
pnpm server         # Express proxy at http://localhost:3000/api/rewrite
pnpm test           # Vitest unit + integration tests
pnpm typecheck      # tsc --noEmit
pnpm lint           # Expo lint
npx expo-doctor     # dependency/config diagnostics
```
