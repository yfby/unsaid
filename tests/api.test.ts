import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError, getApiBaseUrl, requestRewrite } from '../src/lib/api';
import { resolveApiBaseUrl } from '../src/lib/api-base-url';
import { USER_KEY_REJECTED_MESSAGE, type RewriteInput } from '../shared/validation';

const mocks = vi.hoisted(() => ({
  getItem: vi.fn<() => Promise<string | null>>(),
  setItem: vi.fn<(key: string, value: string) => Promise<void>>(),
  getKey: vi.fn<() => Promise<string | null>>(),
  platform: { OS: 'ios' as string },
  constants: { expoConfig: { hostUri: undefined as string | undefined } },
}));

vi.mock('expo-sqlite/kv-store', () => ({
  default: { getItem: mocks.getItem, setItem: mocks.setItem },
}));
vi.mock('../src/lib/user-key', () => ({ getGeminiApiKey: mocks.getKey }));
vi.mock('expo-constants', () => ({ default: mocks.constants }));
vi.mock('react-native', () => ({ Platform: mocks.platform }));

const originalBaseUrl = process.env.EXPO_PUBLIC_API_BASE_URL;
const originalNodeEnv = process.env.NODE_ENV;

function restoreEnv(name: string, value: string | undefined): void {
  if (value === undefined) Reflect.deleteProperty(process.env, name);
  else process.env[name] = value;
}

const input: RewriteInput = {
  scenario: 'decline',
  relationship: 'colleague',
  tone: 'neutral',
  intent: 'decline Friday drinks',
};

function jsonResponse(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

function errorResponse(
  status: number,
  code: string,
  message: string,
  extra: Record<string, unknown> = {},
  headers: Record<string, string> = {},
): Response {
  return jsonResponse(status, { error: { code, message, ...extra } }, headers);
}

beforeEach(() => {
  Reflect.deleteProperty(process.env, 'EXPO_PUBLIC_API_BASE_URL');
  process.env.NODE_ENV = 'development';
  mocks.getItem.mockResolvedValue('dev_test_device');
  mocks.setItem.mockResolvedValue(undefined);
  mocks.getKey.mockResolvedValue(null);
  mocks.platform.OS = 'ios';
  mocks.constants.expoConfig = { hostUri: undefined };
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  restoreEnv('EXPO_PUBLIC_API_BASE_URL', originalBaseUrl);
  restoreEnv('NODE_ENV', originalNodeEnv);
});

describe('proxy base URL', () => {
  it('uses the explicit Expo public env value and trims trailing slashes', () => {
    process.env.EXPO_PUBLIC_API_BASE_URL = ' https://unsaid.vercel.app/// ';
    expect(getApiBaseUrl()).toBe('https://unsaid.vercel.app');
  });

  it('uses the LAN host of the dev server for a physical device', () => {
    mocks.constants.expoConfig = { hostUri: '192.168.1.10:8081' };
    expect(getApiBaseUrl()).toBe('http://192.168.1.10:3000');
  });

  it('keeps localhost for simulators and local web development', () => {
    expect(getApiBaseUrl()).toBe('http://localhost:3000');
    vi.stubGlobal('window', {
      location: { hostname: 'localhost', origin: 'http://localhost:8081' },
    });
    mocks.platform.OS = 'web';
    expect(getApiBaseUrl()).toBe('http://localhost:3000');
  });

  it('uses the page host on a LAN web dev server and the same origin in production', () => {
    vi.stubGlobal('window', {
      location: { hostname: '192.168.1.10', origin: 'http://192.168.1.10:8081' },
    });
    mocks.platform.OS = 'web';
    expect(getApiBaseUrl()).toBe('http://192.168.1.10:3000');

    process.env.NODE_ENV = 'production';
    vi.stubGlobal('window', {
      location: { hostname: 'unsaid.vercel.app', origin: 'https://unsaid.vercel.app/' },
    });
    expect(getApiBaseUrl()).toBe('https://unsaid.vercel.app');
  });

  it('resolves an empty context to the local proxy', () => {
    expect(resolveApiBaseUrl()).toBe('http://localhost:3000');
  });
});

describe('requestRewrite', () => {
  it('posts the input with the device id and optional BYOK key, then returns the message', async () => {
    mocks.getKey.mockResolvedValue('user-key');
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse(200, { message: '  Thanks, I cannot make it.  ' }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(requestRewrite(input)).resolves.toBe('Thanks, I cannot make it.');

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('http://localhost:3000/api/rewrite');
    const headers = init?.headers as Record<string, string>;
    expect(headers['Content-Type']).toBe('application/json');
    expect(headers['X-Device-Id']).toBe('dev_test_device');
    expect(headers['X-User-Gemini-Key']).toBe('user-key');
    expect(JSON.parse(String(init?.body))).toEqual(input);
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it('reports a network failure instead of hiding it as a server error', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockRejectedValue(new TypeError('Failed to fetch')));

    await expect(requestRewrite(input)).rejects.toMatchObject({
      name: 'ApiError',
      code: 'NETWORK',
      message: 'Could not reach Unsaid. Check your connection and try again.',
    });
  });

  it('reports a timeout separately from a network failure', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockRejectedValue(new DOMException('Aborted', 'AbortError')),
    );

    await expect(requestRewrite(input)).rejects.toMatchObject({
      code: 'TIMEOUT',
      message: 'The request took too long. Please try again.',
    });
  });

  it('surfaces Retry-After for a 429 response', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockResolvedValue(
        errorResponse(
          429,
          'RATE_LIMITED',
          'You have made a few requests already. Please wait a moment and try again.',
          {},
          { 'Retry-After': '42' },
        ),
      ),
    );

    const caught = await requestRewrite(input).catch((error: unknown) => error);
    expect(caught).toBeInstanceOf(ApiError);
    expect(caught).toMatchObject({ code: 'RATE_LIMITED', retryAfterSeconds: 42 });
    expect((caught as ApiError).message).toContain('Try again in 42 seconds.');
  });

  it('surfaces validation fields for a 400 response', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockResolvedValue(
        errorResponse(400, 'VALIDATION_ERROR', 'Please check the details.', {
          fields: { draft: 'Draft must be 2000 characters or fewer.' },
        }),
      ),
    );

    await expect(requestRewrite(input)).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
      message: 'Draft must be 2000 characters or fewer.',
      fields: { draft: 'Draft must be 2000 characters or fewer.' },
    });
  });

  it('explains a 413 response', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockResolvedValue(errorResponse(413, 'PAYLOAD_TOO_LARGE', '')),
    );

    await expect(requestRewrite(input)).rejects.toMatchObject({
      code: 'PAYLOAD_TOO_LARGE',
      message: 'That request is too large. Please shorten your draft or intent.',
    });
  });

  it('distinguishes an invalid BYOK key from a general generation failure', async () => {
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(errorResponse(502, 'GENERATION_FAILED', USER_KEY_REJECTED_MESSAGE))
      .mockResolvedValueOnce(errorResponse(502, 'GENERATION_FAILED', ''));
    vi.stubGlobal('fetch', fetchMock);

    await expect(requestRewrite(input)).rejects.toMatchObject({
      code: 'USER_KEY_REJECTED',
      message: USER_KEY_REJECTED_MESSAGE,
    });
    await expect(requestRewrite(input)).rejects.toMatchObject({
      code: 'GENERATION_FAILED',
      message: 'We could not write your message right now. Please try again.',
    });
  });

  it('rejects a successful response with an unusable body', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(200, { nope: true })));

    await expect(requestRewrite(input)).rejects.toMatchObject({
      code: 'BAD_RESPONSE',
      message: 'We could not read the message. Please try again.',
    });
  });
});
