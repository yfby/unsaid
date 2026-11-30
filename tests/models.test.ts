import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FALLBACK_MODELS,
  DEFAULT_MODEL,
  ModelConfigError,
  createModel,
  hasCredentialsFor,
  resolveAvailableModelChain,
  resolveModelChain,
} from '../server/services/models';

function env(values: Record<string, string> = {}): NodeJS.ProcessEnv {
  return values as NodeJS.ProcessEnv;
}

describe('Google-only model chain', () => {
  it('defaults to Gemini 3.5 flash then 3.8 flash', () => {
    expect(DEFAULT_MODEL).toBe('google:gemini-3.5-flash');
    expect(DEFAULT_FALLBACK_MODELS).toBe('google:gemini-3.8-flash');

    const chain = resolveModelChain(env());
    expect(chain.map((entry) => entry.spec)).toEqual([
      'google:gemini-3.5-flash',
      'google:gemini-3.8-flash',
    ]);
    expect(chain.map((entry) => entry.modelId)).toEqual([
      'gemini-3.5-flash',
      'gemini-3.8-flash',
    ]);
  });

  it('de-duplicates models while preserving order', () => {
    const chain = resolveModelChain(
      env({
        UNSAID_MODEL: 'google:gemini-3.5-flash',
        UNSAID_FALLBACK_MODELS: 'google:gemini-3.5-flash, gemini-3.8-flash',
      }),
    );

    expect(chain.map((entry) => entry.spec)).toEqual([
      'google:gemini-3.5-flash',
      'gemini-3.8-flash',
    ]);
  });

  it('rejects non-Google model specs', () => {
    expect(() => createModel('anthropic:claude-haiku-4-5')).toThrow(ModelConfigError);
    expect(() => createModel('openai:gpt-4o')).toThrow(ModelConfigError);
    expect(() => createModel('claude-3-5-haiku')).toThrow(ModelConfigError);
    expect(() => createModel('gpt-4o')).toThrow(ModelConfigError);
  });

  it('accepts a server key or a per-request user key', () => {
    expect(hasCredentialsFor(DEFAULT_MODEL, env())).toBe(false);
    expect(hasCredentialsFor(DEFAULT_MODEL, env({ GEMINI_API_KEY: 'server-key' }))).toBe(true);
    expect(
      hasCredentialsFor(DEFAULT_MODEL, env({ GOOGLE_GENERATIVE_AI_API_KEY: 'legacy-key' })),
    ).toBe(true);
    expect(hasCredentialsFor(DEFAULT_MODEL, env(), 'user-key')).toBe(true);

    expect(resolveAvailableModelChain(env(), 'user-key').map((entry) => entry.spec)).toEqual([
      'google:gemini-3.5-flash',
      'google:gemini-3.8-flash',
    ]);
  });

  it('lets a user key replace the server key for the whole chain', () => {
    const chain = resolveModelChain(env({ GEMINI_API_KEY: 'server-key' }), 'user-key');
    expect(chain.map((entry) => entry.apiKey)).toEqual(['user-key', 'user-key']);
  });

  it('throws when no Google key is configured', () => {
    expect(() => resolveAvailableModelChain(env())).toThrow(ModelConfigError);
  });
});
