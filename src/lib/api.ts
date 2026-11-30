import Storage from 'expo-sqlite/kv-store';

import type { FieldErrors, RewriteInput } from '../../shared/validation';
import { getGeminiApiKey } from './user-key';

const DEFAULT_BASE_URL = 'http://localhost:3000';
const DEVICE_ID_KEY = 'unsaid.deviceId';
const REQUEST_TIMEOUT_MS = 30_000;

export class ApiError extends Error {
  readonly code: string;
  readonly fields?: FieldErrors;
  readonly retryAfterSeconds?: number;

  constructor(
    message: string,
    code: string,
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
  const configured = process.env.EXPO_PUBLIC_API_BASE_URL?.trim();
  return (configured || DEFAULT_BASE_URL).replace(/\/+$/, '');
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

function readError(response: Response, payload: unknown): ApiError {
  const error = isRecord(payload) && isRecord(payload.error) ? payload.error : undefined;
  const code = typeof error?.code === 'string' ? error.code : '';
  const serverMessage = typeof error?.message === 'string' ? error.message : '';
  const fields = isRecord(error?.fields) ? (error.fields as FieldErrors) : undefined;
  const retryHeader = Number(response.headers.get('Retry-After'));
  const retryAfterSeconds = Number.isFinite(retryHeader) && retryHeader > 0 ? retryHeader : undefined;

  if (code === 'VALIDATION_ERROR') {
    const firstFieldError = fields ? Object.values(fields).find(Boolean) : undefined;
    return new ApiError(firstFieldError ?? serverMessage ?? 'Please check your details.', code, {
      fields,
    });
  }
  if (code === 'RATE_LIMITED' || response.status === 429) {
    return new ApiError(
      serverMessage || 'Too many requests. Please wait a moment and try again.',
      'RATE_LIMITED',
      { retryAfterSeconds },
    );
  }
  if (code === 'GENERATION_FAILED' || response.status >= 500) {
    return new ApiError(
      serverMessage || 'We could not write your message right now. Please try again.',
      'GENERATION_FAILED',
    );
  }

  return new ApiError(serverMessage || 'Something went wrong. Please try again.', code || 'UNKNOWN');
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
      // Handled below with a generic, friendly error.
    }

    if (!response.ok) throw readError(response, payload);

    if (!isRecord(payload) || typeof payload.message !== 'string' || !payload.message.trim()) {
      throw new ApiError('We could not read the message. Please try again.', 'BAD_RESPONSE');
    }

    return payload.message.trim();
  } catch (error: unknown) {
    if (error instanceof ApiError) throw error;
    if (error instanceof Error && error.name === 'AbortError') {
      throw new ApiError('The request took too long. Please try again.', 'TIMEOUT');
    }
    throw new ApiError('Could not reach Unsaid. Check your connection and try again.', 'NETWORK');
  } finally {
    clearTimeout(timer);
  }
}
