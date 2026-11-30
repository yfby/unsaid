export const DEFAULT_MODEL = 'google:gemini-3.5-flash';
export const DEFAULT_FALLBACK_MODELS = 'google:gemini-3.8-flash';

export type ModelEntry = {
  /** Value from the environment, used only for internal attempt tracking. */
  spec: string;
  /** Gemini model id passed to @google/genai (the `google:` prefix is stripped). */
  modelId: string;
  /** Server key or per-request BYOK key; never logged. */
  apiKey?: string;
};

export class ModelConfigError extends Error {
  readonly name = 'ModelConfigError';
}

/** Only Google Gemini models are supported. */
function parseSpec(spec: string): { id: string } {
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
  if (prefix && prefix !== 'google') {
    throw new ModelConfigError('A configured model provider is not supported.');
  }
  if (!prefix && !id.startsWith('gemini-')) {
    throw new ModelConfigError('A configured model provider is not supported.');
  }

  return { id };
}

/** `apiKey` is an optional per-request key supplied by the user (BYOK). */
export function createModel(
  spec: string,
  apiKey?: string,
  env: NodeJS.ProcessEnv = process.env,
): ModelEntry {
  const { id } = parseSpec(spec);
  const userKey = apiKey?.trim();
  const serverKey = env.GEMINI_API_KEY?.trim() || env.GOOGLE_GENERATIVE_AI_API_KEY?.trim();

  return { spec, modelId: id, apiKey: userKey || serverKey || undefined };
}

export function hasCredentialsFor(
  spec: string,
  env: NodeJS.ProcessEnv = process.env,
  apiKey?: string,
): boolean {
  parseSpec(spec);
  return Boolean(
    apiKey?.trim() ||
      env.GEMINI_API_KEY?.trim() ||
      env.GOOGLE_GENERATIVE_AI_API_KEY?.trim(),
  );
}

/** Skips models whose key is not configured; throws if none remain. */
export function resolveAvailableModelChain(
  env: NodeJS.ProcessEnv = process.env,
  apiKey?: string,
): ModelEntry[] {
  const available = resolveModelChain(env, apiKey).filter((entry) =>
    hasCredentialsFor(entry.spec, env, apiKey),
  );
  if (available.length === 0) {
    throw new ModelConfigError('The rewriting service is not configured. Please try again later.');
  }
  return available;
}

/**
 * The primary model followed by each fallback, de-duplicated and in order.
 * Both defaults use the same Google key. A user-supplied key, when present,
 * replaces the server key for the whole chain.
 */
export function resolveModelChain(
  env: NodeJS.ProcessEnv = process.env,
  apiKey?: string,
): ModelEntry[] {
  const primary = (env.UNSAID_MODEL ?? DEFAULT_MODEL).trim() || DEFAULT_MODEL;
  const configuredFallbacks = env.UNSAID_FALLBACK_MODELS ?? DEFAULT_FALLBACK_MODELS;
  const fallbacks = configuredFallbacks
    .split(',')
    .map((item: string) => item.trim())
    .filter(Boolean);

  const specs = [primary, ...fallbacks].filter((spec, index, all) => all.indexOf(spec) === index);

  return specs.map((spec) => createModel(spec, apiKey, env));
}
