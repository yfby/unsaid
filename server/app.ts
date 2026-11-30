import { ApiError } from '@google/genai';
import {
  USER_KEY_REJECTED_MESSAGE,
  validateRewriteInput,
  type RewriteInput,
  type FieldErrors,
} from '../shared/validation';
import { rateLimiterFromEnv, type RateLimiter } from './lib/rate-limit';
import { resolveAvailableModelChain } from './services/models';
import { generateRewrite as generateRewriteWithDefaults } from './services/rewrite';

const MAX_BODY_BYTES = 32 * 1024;
const USER_KEY_HEADER = 'x-user-gemini-key';
const MAX_USER_KEY_LENGTH = 200;

// One limiter per process. Recreating it per request silently disabled rate limits.
const defaultRateLimiter = rateLimiterFromEnv();

export type RewriteOptions = { apiKey?: string };

export type RewriteHandlerDeps = {
  /** Injectable for tests; production uses the configured model chain. */
  generateRewrite?: (input: RewriteInput, options: RewriteOptions) => Promise<string>;
  rateLimiter?: RateLimiter;
  allowedOrigin?: string;
};

type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'INVALID_JSON'
  | 'PAYLOAD_TOO_LARGE'
  | 'RATE_LIMITED'
  | 'METHOD_NOT_ALLOWED'
  | 'GENERATION_FAILED';

function errorJson(
  status: number,
  code: ErrorCode,
  message: string,
  extra: Record<string, unknown> = {},
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify({ error: { code, message, ...extra } }), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...headers,
    },
  });
}

function corsHeaders(request: Request, configured: string): Record<string, string> {
  const allowed = configured
    .split(',')
    .map((item) => item.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  if (allowed.includes('*')) return { 'Access-Control-Allow-Origin': '*' };

  const origin = request.headers.get('origin')?.replace(/\/+$/, '');
  if (origin && allowed.includes(origin)) {
    return { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' };
  }
  return {};
}

function clientKey(request: Request): string {
  const device = request.headers.get('x-device-id') ?? request.headers.get('x-unsaid-device-id');
  if (device && /^[A-Za-z0-9_-]{1,64}$/.test(device)) return `device:${device}`;

  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return `ip:${forwarded.split(',')[0]?.trim() || 'unknown'}`;

  const realIp = request.headers.get('x-real-ip');
  return realIp ? `ip:${realIp}` : 'ip:unknown';
}

/** Accepts a user-supplied Gemini key without ever logging it. */
function readUserApiKey(request: Request): string | undefined {
  const raw = request.headers.get(USER_KEY_HEADER)?.trim();
  if (!raw || raw.length > MAX_USER_KEY_LENGTH || /\s/.test(raw)) return undefined;
  return raw;
}

/** Unwraps fallback chains so BYOK key rejections are reported accurately. */
function statusOf(error: unknown, seen = new Set<unknown>()): number | undefined {
  if (!error || typeof error !== 'object' || seen.has(error)) return undefined;
  seen.add(error);

  if (error instanceof ApiError) return error.status;
  if ('cause' in error) return statusOf((error as { cause?: unknown }).cause, seen);
  return undefined;
}

function defaultGenerateRewrite(input: RewriteInput, options: RewriteOptions = {}): Promise<string> {
  return generateRewriteWithDefaults(input, {
    models: resolveAvailableModelChain(process.env, options.apiKey),
    apiKey: options.apiKey,
  });
}

/**
 * Framework-agnostic POST /api/rewrite handler. Accepts a Web Request and
 * returns a Web Response so it works on Vercel and in the local dev server.
 */
export async function handleRewrite(
  request: Request,
  deps: RewriteHandlerDeps = {},
): Promise<Response> {
  const allowedOrigin = deps.allowedOrigin ?? process.env.UNSAID_ALLOWED_ORIGIN ?? '*';
  const cors = corsHeaders(request, allowedOrigin);

  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        ...cors,
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers':
          'Content-Type, X-Device-Id, X-Unsaid-Device-Id, X-User-Gemini-Key',
        'Access-Control-Max-Age': '600',
      },
    });
  }

  if (request.method !== 'POST') {
    return errorJson(
      405,
      'METHOD_NOT_ALLOWED',
      'This endpoint only accepts POST requests.',
      {},
      { ...cors, Allow: 'POST, OPTIONS' },
    );
  }

  const contentLength = Number(request.headers.get('content-length') ?? 0);
  if (contentLength > MAX_BODY_BYTES) {
    return errorJson(413, 'PAYLOAD_TOO_LARGE', 'That request is too large.', {}, cors);
  }

  let rawBody: unknown;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) {
      return errorJson(413, 'PAYLOAD_TOO_LARGE', 'That request is too large.', {}, cors);
    }
    rawBody = text ? JSON.parse(text) : null;
  } catch {
    return errorJson(400, 'INVALID_JSON', 'Please send a valid JSON request.', {}, cors);
  }

  const validation = validateRewriteInput(rawBody);
  if (!validation.success) {
    const fields: FieldErrors = validation.errors;
    return errorJson(
      400,
      'VALIDATION_ERROR',
      fields.form ?? 'Please check the details and try again.',
      { fields },
      cors,
    );
  }

  const limiter = deps.rateLimiter ?? defaultRateLimiter;
  const limit = limiter.check(clientKey(request));
  if (!limit.allowed) {
    return errorJson(
      429,
      'RATE_LIMITED',
      'You have made a few requests already. Please wait a moment and try again.',
      {},
      { ...cors, 'Retry-After': String(limit.retryAfterSeconds) },
    );
  }

  const userApiKey = readUserApiKey(request);

  try {
    const generate = deps.generateRewrite ?? defaultGenerateRewrite;
    const message = await generate(validation.data, { apiKey: userApiKey });

    return new Response(JSON.stringify({ message }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        ...cors,
      },
    });
  } catch (error: unknown) {
    // Log classification only. Never log the prompt, the message, or any key.
    const status = statusOf(error);
    console.error('[unsaid] rewrite failed', {
      name: error instanceof Error ? error.name : 'UnknownError',
      status,
    });

    const keyRejected = Boolean(userApiKey && (status === 401 || status === 403));
    const message = keyRejected
      ? USER_KEY_REJECTED_MESSAGE
      : 'We could not write your message right now. Please try again.';

    return errorJson(502, 'GENERATION_FAILED', message, {}, cors);
  }
}
