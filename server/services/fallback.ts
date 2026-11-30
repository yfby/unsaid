import { APICallError } from 'ai';

export type RetryEvent = {
  failedIndex: number;
  nextIndex: number;
  error: unknown;
};

export type FallbackOptions = {
  isRetryable?: (error: unknown) => boolean;
  onRetry?: (event: RetryEvent) => void;
};

export class FallbackChainError extends Error {
  readonly name = 'FallbackChainError';
  readonly attempts: number;
  readonly cause: unknown;

  constructor(attempts: number, cause: unknown) {
    super('Every model in the fallback chain failed.');
    this.attempts = attempts;
    this.cause = cause;
  }
}

/**
 * Retry only transient provider failures: 503/504/529, explicit overload
 * responses, and timeouts. Validation, auth, and bad-request errors fail fast.
 */
export function isRetryableModelError(error: unknown): boolean {
  if (APICallError.isInstance(error)) {
    const status = error.statusCode;
    if (status === 503 || status === 504 || status === 529) return true;
    return /overload|temporarily unavailable|timed?\s*out/i.test(error.message);
  }

  if (error instanceof Error) {
    return /^(TimeoutError|AbortError)$/.test(error.name) ||
      /overload|timed?\s*out/i.test(error.message);
  }

  return false;
}

/**
 * Runs `run` against each item in order until one succeeds or no retryable
 * attempts remain. The error message/prompt is never logged here.
 */
export async function withModelFallback<TItem, TResult>(
  items: readonly TItem[],
  run: (item: TItem, index: number) => Promise<TResult>,
  options: FallbackOptions = {},
): Promise<TResult> {
  if (items.length === 0) {
    throw new FallbackChainError(0, new Error('No models are configured.'));
  }

  const shouldRetry = options.isRetryable ?? isRetryableModelError;
  let lastError: unknown;

  for (let index = 0; index < items.length; index += 1) {
    try {
      return await run(items[index], index);
    } catch (error) {
      lastError = error;
      const nextIndex = index + 1;
      const hasNext = nextIndex < items.length;

      if (!hasNext || !shouldRetry(error)) {
        throw new FallbackChainError(index + 1, error);
      }

      options.onRetry?.({ failedIndex: index, nextIndex, error });
    }
  }

  throw new FallbackChainError(items.length, lastError);
}
