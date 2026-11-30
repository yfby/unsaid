import { ApiError, Type } from '@google/genai';
import { describe, expect, it, vi } from 'vitest';
import { handleRewrite } from '../server/app';
import { createInMemoryRateLimiter } from '../server/lib/rate-limit';
import type { ModelEntry } from '../server/services/models';
import { generateRewrite, type GenerateFn } from '../server/services/rewrite';

const validBody = {
  scenario: 'decline',
  relationship: 'colleague',
  tone: 'gentle',
  intent: "decline a colleague's Friday drinks invitation, need to pick up my kid",
};

function request(body: unknown = validBody): Request {
  return new Request('http://localhost/api/rewrite', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Device-Id': 'test-device-1' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/rewrite (mocked model)', () => {
  it('returns only the rewritten message with a 200 response', async () => {
    const generate = vi.fn<GenerateFn>(async () => ({
      object: { message: 'Thanks for the invite! I can’t make it Friday.' },
    }));

    const response = await handleRewrite(request(), {
      generateRewrite: (input) =>
        generateRewrite(input, {
          models: [
            { spec: 'mock-primary', modelId: 'gemini-3.5-flash' } satisfies ModelEntry,
            { spec: 'mock-fallback', modelId: 'gemini-3.8-flash' } satisfies ModelEntry,
          ],
          generate,
          timeoutMs: 1000,
        }),
      rateLimiter: createInMemoryRateLimiter({ max: 10, windowMs: 60_000 }),
    });

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(await response.json()).toEqual({
      message: 'Thanks for the invite! I can’t make it Friday.',
    });

    expect(generate).toHaveBeenCalledTimes(1);
    const options = generate.mock.calls[0]?.[0];
    expect(options?.schema.type).toBe(Type.OBJECT);
    expect(Object.keys(options?.schema.properties ?? {})).toEqual(['message']);
    expect(options?.prompt).toContain('<intent>');
    expect(options?.prompt).toContain('pick up my kid');
    expect(options?.system).toContain('ONE message the person can send as-is');
  });

  it('forwards a custom situation to the model prompt', async () => {
    const generate = vi.fn<GenerateFn>(async () => ({
      object: { message: 'Hello, may I have two more weeks to pay?' },
    }));

    const response = await handleRewrite(
      new Request('http://localhost/api/rewrite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Device-Id': 'test-device-custom' },
        body: JSON.stringify({
          scenario: 'custom',
          customScenario: 'ask my landlord for two more weeks to pay rent',
          relationship: 'other',
          customRelationship: 'landlord',
          tone: 'custom',
          customTone: 'polite but direct',
          intent: 'I can pay on the 15th',
        }),
      }),
      {
        generateRewrite: (input) =>
          generateRewrite(input, {
            models: [{ spec: 'mock-primary', modelId: 'gemini-3.5-flash' } satisfies ModelEntry],
            generate,
            timeoutMs: 1000,
          }),
        rateLimiter: createInMemoryRateLimiter({ max: 10, windowMs: 60_000 }),
      },
    );

    expect(response.status).toBe(200);
    const options = generate.mock.calls[0]?.[0];
    expect(options?.prompt).toContain(
      '<custom_situation>\nask my landlord for two more weeks to pay rent\n</custom_situation>',
    );
    expect(options?.prompt).toContain('<custom_relationship>\nlandlord\n</custom_relationship>');
    expect(options?.prompt).toContain('<custom_tone>\npolite but direct\n</custom_tone>');
  });

  it('passes a user-supplied Gemini key through to generation', async () => {
    const generateRewrite = vi.fn(async (_input: unknown, options: { apiKey?: string }) => {
      expect(options.apiKey).toBe('user-gemini-key');
      return 'You can do this.';
    });

    const response = await handleRewrite(
      new Request('http://localhost/api/rewrite', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Device-Id': 'test-device-byok',
          'X-User-Gemini-Key': 'user-gemini-key',
        },
        body: JSON.stringify(validBody),
      }),
      {
        generateRewrite,
        rateLimiter: createInMemoryRateLimiter({ max: 10, windowMs: 60_000 }),
      },
    );

    expect(response.status).toBe(200);
    expect(generateRewrite).toHaveBeenCalledTimes(1);
  });

  it('returns friendly inline errors for invalid input without calling the model', async () => {
    const generate = vi.fn<GenerateFn>();

    const response = await handleRewrite(request({ ...validBody, draft: '', intent: '' }), {
      generateRewrite: (input) => generateRewrite(input, { generate }),
      rateLimiter: createInMemoryRateLimiter({ max: 10, windowMs: 60_000 }),
    });

    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(body.error.fields.form).toBeTruthy();
    expect(generate).not.toHaveBeenCalled();
  });

  it('shows a BYOK-specific error when a user key is rejected', async () => {
    const generate = vi.fn<GenerateFn>(async () => {
      throw new ApiError({ message: 'Unauthorized', status: 401 });
    });

    const response = await handleRewrite(
      new Request('http://localhost/api/rewrite', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Device-Id': 'test-device-bad-key',
          'X-User-Gemini-Key': 'bad-key',
        },
        body: JSON.stringify(validBody),
      }),
      {
        generateRewrite: (input) =>
          generateRewrite(input, {
            models: [{ spec: 'mock-primary', modelId: 'gemini-3.5-flash' } satisfies ModelEntry],
            generate,
          }),
        rateLimiter: createInMemoryRateLimiter({ max: 10, windowMs: 60_000 }),
      },
    );

    expect(response.status).toBe(502);
    expect((await response.json()).error.message).toContain('Gemini key was not accepted');
  });

  it('rate limits repeated requests from the same device', async () => {
    const deps = {
      generateRewrite: vi.fn<(input: Parameters<typeof generateRewrite>[0]) => Promise<string>>(
        async () => 'You can do this.',
      ),
      rateLimiter: createInMemoryRateLimiter({ max: 1, windowMs: 60_000 }),
    };

    const first = await handleRewrite(request(), deps);
    const second = await handleRewrite(request(), deps);

    expect(first.status).toBe(200);
    expect(second.status).toBe(429);
    expect(Number(second.headers.get('Retry-After'))).toBeGreaterThan(0);
    expect(deps.generateRewrite).toHaveBeenCalledTimes(1);
  });
});

describe('CORS for POST /api/rewrite', () => {
  function preflight(origin: string): Request {
    return new Request('http://localhost/api/rewrite', {
      method: 'OPTIONS',
      headers: {
        Origin: origin,
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'content-type, x-device-id, x-user-gemini-key',
      },
    });
  }

  it('allows the app headers in the default wildcard preflight', async () => {
    const response = await handleRewrite(preflight('http://localhost:8081'));

    expect(response.status).toBe(204);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(response.headers.get('Access-Control-Allow-Methods')).toBe('POST, OPTIONS');
    const allowedHeaders = response.headers.get('Access-Control-Allow-Headers') ?? '';
    expect(allowedHeaders).toContain('X-Device-Id');
    expect(allowedHeaders).toContain('X-User-Gemini-Key');
  });

  it('accepts a configured origin even with a trailing slash', async () => {
    const response = await handleRewrite(preflight('http://localhost:8081'), {
      allowedOrigin: 'https://example.com, http://localhost:8081/',
    });

    expect(response.status).toBe(204);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('http://localhost:8081');
    expect(response.headers.get('Vary')).toBe('Origin');
  });

  it('does not allow an unlisted origin', async () => {
    const response = await handleRewrite(preflight('http://evil.example'), {
      allowedOrigin: 'https://unsaid.app',
    });

    expect(response.status).toBe(204);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  it('adds the allowed origin to successful POST responses', async () => {
    const response = await handleRewrite(
      new Request('http://localhost/api/rewrite', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:8081',
          'X-Device-Id': 'cors-device',
        },
        body: JSON.stringify(validBody),
      }),
      {
        allowedOrigin: 'http://localhost:8081',
        generateRewrite: async () => 'You can do this.',
        rateLimiter: createInMemoryRateLimiter({ max: 10, windowMs: 60_000 }),
      },
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('http://localhost:8081');
  });
});
