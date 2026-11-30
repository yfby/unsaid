import { APICallError } from 'ai';
import { describe, expect, it, vi } from 'vitest';
import {
  FallbackChainError,
  isRetryableModelError,
  withModelFallback,
  type RetryEvent,
} from '../server/services/fallback';

function overloaded(statusCode = 503): APICallError {
  return new APICallError({
    message: 'Provider overloaded',
    url: 'https://example.test/generate',
    requestBodyValues: {},
    statusCode,
    isRetryable: true,
  });
}

describe('withModelFallback', () => {
  it('retries the next model when the primary returns 503', async () => {
    const events: RetryEvent[] = [];
    const run = vi
      .fn<(item: string, index: number) => Promise<string>>()
      .mockRejectedValueOnce(overloaded())
      .mockResolvedValueOnce('Fallback message');

    const result = await withModelFallback(['primary', 'fallback'], run, {
      onRetry: (event) => events.push(event),
    });

    expect(result).toBe('Fallback message');
    expect(run).toHaveBeenCalledTimes(2);
    expect(run).toHaveBeenNthCalledWith(1, 'primary', 0);
    expect(run).toHaveBeenNthCalledWith(2, 'fallback', 1);
    expect(events).toHaveLength(1);
    expect(events[0]?.failedIndex).toBe(0);
    expect(events[0]?.nextIndex).toBe(1);
  });

  it('walks the whole chain before returning an error', async () => {
    const run = vi
      .fn<(item: string, index: number) => Promise<string>>()
      .mockRejectedValueOnce(overloaded(503))
      .mockRejectedValueOnce(overloaded(529))
      .mockResolvedValueOnce('Third model wins');

    await expect(withModelFallback(['a', 'b', 'c'], run)).resolves.toBe('Third model wins');
    expect(run).toHaveBeenCalledTimes(3);
  });

  it('throws after every model fails', async () => {
    const run = vi.fn<(item: string, index: number) => Promise<string>>().mockRejectedValue(overloaded());

    await expect(withModelFallback(['a', 'b'], run)).rejects.toMatchObject({
      name: 'FallbackChainError',
      attempts: 2,
    });
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('does not retry non-transient errors', async () => {
    const badRequest = new APICallError({
      message: 'Invalid request',
      url: 'https://example.test/generate',
      requestBodyValues: {},
      statusCode: 400,
    });
    const run = vi.fn<(item: string, index: number) => Promise<string>>().mockRejectedValue(badRequest);

    await expect(withModelFallback(['a', 'b'], run)).rejects.toBeInstanceOf(FallbackChainError);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('rejects an empty chain', async () => {
    const run = vi.fn<(item: string, index: number) => Promise<string>>();
    await expect(withModelFallback([], run)).rejects.toBeInstanceOf(FallbackChainError);
    expect(run).not.toHaveBeenCalled();
  });
});

describe('isRetryableModelError', () => {
  it('treats 503, 504, 529, overload and timeout as retryable', () => {
    expect(isRetryableModelError(overloaded(503))).toBe(true);
    expect(isRetryableModelError(overloaded(504))).toBe(true);
    expect(isRetryableModelError(overloaded(529))).toBe(true);
    expect(isRetryableModelError(new Error('model overloaded'))).toBe(true);
    expect(isRetryableModelError(Object.assign(new Error(''), { name: 'TimeoutError' }))).toBe(true);
  });

  it('does not retry ordinary failures', () => {
    expect(isRetryableModelError(new Error('bad input'))).toBe(false);
    expect(
      isRetryableModelError(
        new APICallError({
          message: 'Unauthorized',
          url: 'https://example.test/generate',
          requestBodyValues: {},
          statusCode: 401,
        }),
      ),
    ).toBe(false);
  });
});
