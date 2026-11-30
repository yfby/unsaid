import type { LanguageModel } from 'ai';
import { describe, expect, it, vi } from 'vitest';
import { handleRewrite } from '../server/app';
import { createInMemoryRateLimiter } from '../server/lib/rate-limit';
import { generateRewrite, type GenerateObjectFn } from '../server/services/rewrite';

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
    const generateObject = vi.fn<GenerateObjectFn>(async () => ({
      object: { message: 'Thanks for the invite! I can’t make it Friday.' },
    }));

    const response = await handleRewrite(request(), {
      generateRewrite: (input) =>
        generateRewrite(input, {
          models: [
            { spec: 'mock-primary', model: {} as LanguageModel },
            { spec: 'mock-fallback', model: {} as LanguageModel },
          ],
          generateObject,
          timeoutMs: 1000,
        }),
      rateLimiter: createInMemoryRateLimiter({ max: 10, windowMs: 60_000 }),
    });

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(await response.json()).toEqual({
      message: 'Thanks for the invite! I can’t make it Friday.',
    });

    expect(generateObject).toHaveBeenCalledTimes(1);
    const options = generateObject.mock.calls[0]?.[0];
    expect(Object.keys(options?.schema.shape ?? {})).toEqual(['message']);
    expect(options?.prompt).toContain('<intent>');
    expect(options?.prompt).toContain('pick up my kid');
    expect(options?.system).toContain('ONE message the person can send as-is');
  });

  it('forwards a custom situation to the model prompt', async () => {
    const generateObject = vi.fn<GenerateObjectFn>(async () => ({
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
            models: [{ spec: 'mock-primary', model: {} as LanguageModel }],
            generateObject,
            timeoutMs: 1000,
          }),
        rateLimiter: createInMemoryRateLimiter({ max: 10, windowMs: 60_000 }),
      },
    );

    expect(response.status).toBe(200);
    const options = generateObject.mock.calls[0]?.[0];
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
    const generateObject = vi.fn<GenerateObjectFn>();

    const response = await handleRewrite(request({ ...validBody, draft: '', intent: '' }), {
      generateRewrite: (input) => generateRewrite(input, { generateObject }),
      rateLimiter: createInMemoryRateLimiter({ max: 10, windowMs: 60_000 }),
    });

    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(body.error.fields.form).toBeTruthy();
    expect(generateObject).not.toHaveBeenCalled();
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
