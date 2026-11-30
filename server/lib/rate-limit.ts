export type RateLimitResult = {
  allowed: boolean;
  retryAfterSeconds: number;
};

export type RateLimiter = {
  check: (key: string) => RateLimitResult;
};

export type RateLimitOptions = {
  max?: number;
  windowMs?: number;
  now?: () => number;
};

/**
 * Per-process sliding-window limiter. Suitable for local use and a single
 * deployment instance; a shared store is needed for multi-instance hosting.
 */
export function createInMemoryRateLimiter(options: RateLimitOptions = {}): RateLimiter {
  const max = options.max ?? 10;
  const windowMs = options.windowMs ?? 10 * 60 * 1000;
  const now = options.now ?? Date.now;
  const hits = new Map<string, number[]>();

  return {
    check(key) {
      const time = now();
      const cutoff = time - windowMs;
      const recent = (hits.get(key) ?? []).filter((timestamp) => timestamp > cutoff);

      if (recent.length >= max) {
        hits.set(key, recent);
        const oldest = recent[0] ?? time;
        return {
          allowed: false,
          retryAfterSeconds: Math.max(1, Math.ceil((oldest + windowMs - time) / 1000)),
        };
      }

      recent.push(time);
      hits.set(key, recent);

      // Bound memory even if many ephemeral device ids hit the endpoint.
      if (hits.size > 5000) {
        for (const [entryKey, timestamps] of hits) {
          if (timestamps.every((timestamp) => timestamp <= cutoff)) hits.delete(entryKey);
        }
      }

      return { allowed: true, retryAfterSeconds: 0 };
    },
  };
}

export function rateLimiterFromEnv(env: NodeJS.ProcessEnv = process.env): RateLimiter {
  const max = Number(env.UNSAID_RATE_LIMIT_MAX ?? 10);
  const windowMs = Number(env.UNSAID_RATE_LIMIT_WINDOW_MS ?? 10 * 60 * 1000);

  return createInMemoryRateLimiter({
    max: Number.isFinite(max) && max > 0 ? max : 10,
    windowMs: Number.isFinite(windowMs) && windowMs > 0 ? windowMs : 10 * 60 * 1000,
  });
}
