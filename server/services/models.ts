import type { LanguageModel } from 'ai';
import { anthropic } from '@ai-sdk/anthropic';
import { google } from '@ai-sdk/google';

export const DEFAULT_MODEL = 'google:gemini-2.5-flash';
export const DEFAULT_FALLBACK_MODELS = 'anthropic:claude-haiku-4-5';

export type ModelEntry = {
  /** Value from the environment, used only for internal attempt tracking. */
  spec: string;
  model: LanguageModel;
};

export class ModelConfigError extends Error {
  readonly name = 'ModelConfigError';
}

type ProviderName = 'google' | 'anthropic';

function parseSpec(spec: string): { provider: ProviderName; id: string } {
  const value = spec.trim();
  if (!value || !/^[a-zA-Z0-9._:-]{1,100}$/.test(value)) {
    throw new ModelConfigError('A configured model name is invalid.');
  }

  const separator = value.indexOf(':');
  const prefix = separator === -1 ? '' : value.slice(0, separator).toLowerCase();
  const id = separator === -1 ? value : value.slice(separator + 1);

  if (!id) {
    throw new ModelConfigError('A configured model name is invalid.');
  }

  if (prefix === 'google' || (!prefix && id.startsWith('gemini-'))) {
    return { provider: 'google', id };
  }
  if (prefix === 'anthropic' || (!prefix && id.startsWith('claude-'))) {
    return { provider: 'anthropic', id };
  }

  throw new ModelConfigError('A configured model provider is not supported.');
}

export function createModel(spec: string): ModelEntry['model'] {
  const { provider, id } = parseSpec(spec);
  return provider === 'google' ? google(id) : anthropic(id);
}

export function hasCredentialsFor(spec: string, env: NodeJS.ProcessEnv = process.env): boolean {
  const { provider } = parseSpec(spec);
  return provider === 'google'
    ? Boolean(env.GOOGLE_GENERATIVE_AI_API_KEY)
    : Boolean(env.ANTHROPIC_API_KEY);
}

/** Skips models whose provider key is not configured; throws if none remain. */
export function resolveAvailableModelChain(env: NodeJS.ProcessEnv = process.env): ModelEntry[] {
  const available = resolveModelChain(env).filter((entry) => hasCredentialsFor(entry.spec, env));
  if (available.length === 0) {
    throw new ModelConfigError('The rewriting service is not configured. Please try again later.');
  }
  return available;
}

/**
 * The primary model followed by each fallback, de-duplicated and in order.
 * Missing API keys are detected by the AI SDK at call time and surfaced as a
 * friendly server error; they are never logged or returned to the client.
 */
export function resolveModelChain(env: NodeJS.ProcessEnv = process.env): ModelEntry[] {
  const primary = (env.UNSAID_MODEL ?? DEFAULT_MODEL).trim() || DEFAULT_MODEL;
  const configuredFallbacks = env.UNSAID_FALLBACK_MODELS ?? DEFAULT_FALLBACK_MODELS;
  const fallbacks = configuredFallbacks
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

  const specs = [primary, ...fallbacks].filter((spec, index, all) => all.indexOf(spec) === index);

  return specs.map((spec) => ({ spec, model: createModel(spec) }));
}
