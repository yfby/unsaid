# Unsaid

A small mobile app that turns a difficult draft (or just an intent) into **one** message you can send as-is. No chatbot, no threads, no follow-up questions, no alternatives — one request, one response.

The React Native app never calls an LLM. It sends one JSON request to a thin server proxy that uses the Vercel AI SDK with a single-field Zod schema (`{ message: string }`).

## What's where

| Path | Purpose |
| --- | --- |
| `src/app/` | Expo Router screens: Compose, Result, History, Settings |
| `src/lib/` | API client, on-device SQLite history |
| `src/context/` | In-memory state for the result screen |
| `shared/validation.ts` | Input validation shared by app and server |
| `server/` | Framework-agnostic `Request → Response` handler, services, prompts, local dev server |
| `api/rewrite.ts` | Vercel function entry point (`POST /api/rewrite`) |
| `tests/` | Unit tests and a mocked integration test |

## Requirements

- Node 20+ and npm
- Expo SDK 58 (this repo pins `expo ~58.1.0`)
- At least one model provider API key (Google or Anthropic)

## Setup

```bash
npm install
cp .env.example .env
```

Fill in `.env` with at least one provider key. The app reads `EXPO_PUBLIC_*` values from the same file through Expo's env handling.

### Environment variables

| Variable | Required | Description |
| --- | --- | --- |
| `GOOGLE_GENERATIVE_AI_API_KEY` | one provider key | Server-only Google API key |
| `ANTHROPIC_API_KEY` | one provider key | Server-only Anthropic API key |
| `UNSAID_MODEL` | no | Primary model, default `google:gemini-2.5-flash` |
| `UNSAID_FALLBACK_MODELS` | no | Comma-separated fallbacks, default `anthropic:claude-haiku-4-5` |
| `UNSAID_TIMEOUT_MS` | no | Per-model timeout, default `15000` |
| `UNSAID_RATE_LIMIT_MAX` | no | Requests per window, default `10` |
| `UNSAID_RATE_LIMIT_WINDOW_MS` | no | Window length in ms, default `600000` (10 minutes) |
| `UNSAID_ALLOWED_ORIGIN` | no | Comma-separated CORS origins, default `*` |
| `PORT` | no | Local dev server port, default `3000` |
| `EXPO_PUBLIC_API_BASE_URL` | no | Proxy base URL, default `http://localhost:3000` |

Provider keys are read only by the server. Never put them in an `EXPO_PUBLIC_` variable.

## Run locally

Terminal 1 — proxy:

```bash
npm run server
```

Terminal 2 — Expo:

```bash
npm start
```

Then open iOS/Android with Expo Go or a development build, or press `w` for web.

`EXPO_PUBLIC_API_BASE_URL=http://localhost:3000` works for the simulator and web. On a physical device, `localhost` points at the phone, so set it to your computer's LAN address, for example:

```text
EXPO_PUBLIC_API_BASE_URL=http://192.168.1.10:3000
```

Restart Expo after changing env values.

## Deploy the proxy

`api/rewrite.ts` is a Vercel function using the Web `Request`/`Response` API. Deploy the repository to Vercel and set the same server variables (except `PORT`) in the project's Environment Variables. Then set `EXPO_PUBLIC_API_BASE_URL` to the deployment URL before building the app.

The rate limiter is in-memory, which suits local use and a single instance. For multiple serverless instances, replace `server/lib/rate-limit.ts` with a shared store (for example Upstash Redis).

## API contract

`POST /api/rewrite`

```json
{
  "scenario": "decline | boundary | disappointment",
  "relationship": "colleague | family | friend | partner | other",
  "tone": "gentle | neutral | firm",
  "draft": "optional text, max 2000 chars",
  "intent": "optional text, max 2000 chars"
}
```

At least one of `draft`/`intent` is required. Send `X-Device-Id` (generated on-device) for per-device rate limiting; the server falls back to IP.

Success: `200 { "message": "..." }`

Errors:

- `400 VALIDATION_ERROR` with `{ error: { code, message, fields } }`
- `429 RATE_LIMITED` with `Retry-After` header
- `502 GENERATION_FAILED` — the whole model chain failed
- `405 METHOD_NOT_ALLOWED`, `413 PAYLOAD_TOO_LARGE`, `400 INVALID_JSON`

Fallbacks are attempted only for transient provider failures (503/504/529, overload, timeout); other errors fail fast. Error responses contain friendly text and never include provider details or message content.

## Privacy

- No accounts and no analytics.
- Drafts, intents, and results are stored only in local SQLite on the device; history can be deleted per message or all at once.
- Message content is never logged by the app or the proxy. The proxy logs only an error class and status code on failure.
- A random anonymous device id is stored locally solely for rate limiting.

## Commands

```bash
npm start          # Expo dev server
npm run ios        # iOS simulator
npm run android    # Android emulator
npm run web        # browser
npm run server     # local proxy at http://localhost:3000/api/rewrite
npm test           # Vitest unit + integration tests
npm run typecheck  # tsc --noEmit
npm run lint       # Expo lint
```
