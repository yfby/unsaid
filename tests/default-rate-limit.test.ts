import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { handleRewrite as HandleRewriteFn } from '../server/app';

const originalMax = process.env.UNSAID_RATE_LIMIT_MAX;
let handleRewrite: typeof HandleRewriteFn;

function post(): Request {
  return new Request('http://localhost/api/rewrite', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Device-Id': 'default-limiter-device',
    },
    body: JSON.stringify({
      scenario: 'decline',
      relationship: 'colleague',
      tone: 'neutral',
      intent: 'decline Friday drinks',
    }),
  });
}

beforeAll(async () => {
  process.env.UNSAID_RATE_LIMIT_MAX = '2';
  // Dynamic import so the module-level limiter reads the test limit.
  ({ handleRewrite } = await import('../server/app'));
});

afterAll(() => {
  if (originalMax === undefined) Reflect.deleteProperty(process.env, 'UNSAID_RATE_LIMIT_MAX');
  else process.env.UNSAID_RATE_LIMIT_MAX = originalMax;
});

describe('default rate limiter', () => {
  it('persists across requests when no limiter is injected', async () => {
    const deps = { generateRewrite: async () => 'You can do this.' };

    const first = await handleRewrite(post(), deps);
    const second = await handleRewrite(post(), deps);
    const third = await handleRewrite(post(), deps);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(third.status).toBe(429);
    expect(Number(third.headers.get('Retry-After'))).toBeGreaterThan(0);
  });
});
