import Constants from 'expo-constants';
import Storage from 'expo-sqlite/kv-store';
import { Platform } from 'react-native';

import {
  USER_KEY_REJECTED_MESSAGE,
  type FieldErrors,
  type RewriteInput,
} from '../../shared/validation';
import { resolveApiBaseUrl } from './api-base-url';
import { getGeminiApiKey } from './user-key';

const DEVICE_ID_KEY = 'unsaid.deviceId';
const REQUEST_TIMEOUT_MS = 30_000;

export type ApiErrorCode =
  | 'VALIDATION_ERROR'
  | 'INVALID_JSON'
  | 'PAYLOAD_TOO_LARGE'
  | 'RATE_LIMITED'
  | 'GENERATION_FAILED'
  | 'USER_KEY_REJECTED'
  | 'METHOD_NOT_ALLOWED'
  | 'BAD_RESPONSE'
  | 'NETWORK'
  | 'TIMEOUT'
  | 'UNKNOWN';

export class ApiError extends Error {
  readonly code: ApiErrorCode;
  readonly fields?: FieldErrors;
  readonly retryAfterSeconds?: number;

  constructor(
    message: string,
    code: ApiErrorCode,
    extras: { fields?: FieldErrors; retryAfterSeconds?: number } = {},
  ) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.fields = extras.fields;
    this.retryAfterSeconds = extras.retryAfterSeconds;
  }
}

/** The app never talks to a model provider directly, only to this proxy. */
export function getApiBaseUrl(): string {
  return resolveApiBaseUrl({
    configured: process.env.EXPO_PUBLIC_API_BASE_URL,
    platform: Platform.OS,
    hostUri: Constants.expoConfig?.hostUri,
    location:
      typeof window === 'undefined'
        ? null
        : { hostname: window.location.hostname, origin: window.location.origin },
    isDev: process.env.NODE_ENV !== 'production',
  });
}

let deviceIdPromise: Promise<string> | null = null;

/** Stable, anonymous id used only for per-device rate limiting. */
export function getDeviceId(): Promise<string> {
  if (!deviceIdPromise) {
    deviceIdPromise = (async () => {
      const stored = await Storage.getItem(DEVICE_ID_KEY);
      if (stored && /^[A-Za-z0-9_-]{1,64}$/.test(stored)) return stored;

      const generated = `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      await Storage.setItem(DEVICE_ID_KEY, generated);
      return generated;
    })().catch((error: unknown) => {
      deviceIdPromise = null;
      throw error;
    });
  }
  return deviceIdPromise;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Maps a wire error to a specific, friendly client error without logging it. */
function readError(response: Response, payload: unknown): ApiError {
  const error = isRecord(payload) && isRecord(payload.error) ? payload.error : undefined;
  const code = typeof error?.code === 'string' ? error.code : '';
  const serverMessage = typeof error?.message === 'string' ? error.message : '';
  const fields = isRecord(error?.fields) ? (error.fields as FieldErrors) : undefined;
  const retryHeader = Number(response.headers.get('Retry-After'));
  const retryAfterSeconds = Number.isFinite(retryHeader) && retryHeader > 0 ? retryHeader : undefined;

  if (response.status === 400 && code === 'VALIDATION_ERROR') {
    const firstFieldError = fields ? Object.values(fields).find(Boolean) : undefined;
    return new ApiError(firstFieldError ?? serverMessage ?? 'Please check your details.', code, {
      fields,
    });
  }

  if (response.status === 400 && code === 'INVALID_JSON') {
    return new ApiError(serverMessage || 'Please send a valid JSON request.', 'INVALID_JSON');
  }

  if (response.status === 400) {
    return new ApiError(serverMessage || 'Please check your details and try again.', 'UNKNOWN', {
      fields,
    });
  }

  if (response.status === 405) {
    return new ApiError(
      serverMessage || 'This request is not supported. Please try again.',
      'METHOD_NOT_ALLOWED',
    );
  }

  if (response.status === 413) {
    return new ApiError(
      serverMessage || 'That request is too large. Please shorten your draft or intent.',
      'PAYLOAD_TOO_LARGE',
    );
  }

  if (response.status === 429 || code === 'RATE_LIMITED') {
    const retryHint = retryAfterSeconds ? ` Try again in ${retryAfterSeconds} seconds.` : '';
    return new ApiError(
      `${serverMessage || 'Too many requests. Please wait a moment and try again.'}${retryHint}`,
      'RATE_LIMITED',
      { retryAfterSeconds },
    );
  }

  // The wire code stays GENERATION_FAILED; a rejected BYOK key is identified by
  // the friendly message the server already sends, so the API shape is unchanged.
  if (response.status === 502 || code === 'GENERATION_FAILED') {
    if (serverMessage === USER_KEY_REJECTED_MESSAGE) {
      return new ApiError(serverMessage, 'USER_KEY_REJECTED');
    }
    return new ApiError(
      serverMessage || 'We could not write your message right now. Please try again.',
      'GENERATION_FAILED',
    );
  }

  if (response.status >= 500) {
    return new ApiError(
      serverMessage || 'We could not write your message right now. Please try again.',
      'GENERATION_FAILED',
    );
  }

  return new ApiError(serverMessage || 'Something went wrong. Please try again.', 'UNKNOWN');
}

/**
 * Sends one rewrite request and returns one message. No conversation state is
 * kept between calls; each press is an independent request.
 */
export async function requestRewrite(input: RewriteInput): Promise<string> {
  const [deviceId, userKey] = await Promise.all([
    getDeviceId().catch(() => undefined),
    getGeminiApiKey().catch(() => undefined),
  ]);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(`${getApiBaseUrl()}/api/rewrite`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(deviceId ? { 'X-Device-Id': deviceId } : {}),
        ...(userKey ? { 'X-User-Gemini-Key': userKey } : {}),
      },
      body: JSON.stringify(input),
      signal: controller.signal,
    });

    let payload: unknown = null;
    try {
      payload = await response.json();
    } catch {
      // Error responses without JSON are handled from the status code.
    }

    if (!response.ok) throw readError(response, payload);

    if (!isRecord(payload) || typeof payload.message !== 'string' || !payload.message.trim()) {
      throw new ApiError('We could not read the message. Please try again.', 'BAD_RESPONSE');
    }

    return payload.message.trim();
  } catch (error: unknown) {
    if (error instanceof ApiError) throw error;
    if (controller.signal.aborted || (error instanceof Error && error.name === 'AbortError')) {
      throw new ApiError('The request took too long. Please try again.', 'TIMEOUT');
    }
    throw new ApiError('Could not reach Unsaid. Check your connection and try again.', 'NETWORK');
  } finally {
    clearTimeout(timer);
  }
}
