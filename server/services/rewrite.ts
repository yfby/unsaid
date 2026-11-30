import { GoogleGenAI, Type } from '@google/genai';
import type { RewriteInput } from '../../shared/validation';
import { SYSTEM_PROMPT, buildRewritePrompt } from '../prompts';
import { withModelFallback, type FallbackOptions } from './fallback';
import { resolveModelChain, type ModelEntry } from './models';

/** Exactly one field: the message the sender can copy and send. */
export const MESSAGE_JSON_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    message: {
      type: Type.STRING,
      description: 'The single message, ready to send as-is.',
    },
  },
  required: ['message'],
  propertyOrdering: ['message'],
} as const;

export type GenerateFn = (options: {
  modelId: string;
  apiKey?: string;
  system: string;
  prompt: string;
  schema: typeof MESSAGE_JSON_SCHEMA;
  abortSignal: AbortSignal;
}) => Promise<{ object: { message: string } }>;

const defaultGenerate: GenerateFn = async (options) => {
  // responseJsonSchema enforces the shape; retry handling is owned by the chain.
  const client = new GoogleGenAI(options.apiKey ? { apiKey: options.apiKey } : {});
  const response = await client.models.generateContent({
    model: options.modelId,
    contents: options.prompt,
    config: {
      systemInstruction: options.system,
      responseMimeType: 'application/json',
      responseJsonSchema: options.schema,
      abortSignal: options.abortSignal,
    },
  });

  const text = response.text?.trim();
  if (!text) throw new EmptyMessageError();

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new MalformedResponseError();
  }

  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    !('message' in parsed) ||
    typeof parsed.message !== 'string'
  ) {
    throw new MalformedResponseError();
  }

  return { object: { message: parsed.message } };
};

export type RewriteDeps = {
  /** Injected in tests; defaults to UNSAID_MODEL + UNSAID_FALLBACK_MODELS. */
  models?: readonly ModelEntry[];
  /** Per-request user key (BYOK); replaces the server key when supplied. */
  apiKey?: string;
  generate?: GenerateFn;
  timeoutMs?: number;
  onRetry?: FallbackOptions['onRetry'];
};

export class EmptyMessageError extends Error {
  readonly name = 'EmptyMessageError';
  constructor() {
    super('The model returned an empty message.');
  }
}

export class MalformedResponseError extends Error {
  readonly name = 'MalformedResponseError';
  constructor() {
    super('The model returned a response in an unexpected format.');
  }
}

function configuredTimeoutMs(): number {
  const parsed = Number(process.env.UNSAID_TIMEOUT_MS ?? 15_000);
  return Number.isFinite(parsed) && parsed >= 1000 ? parsed : 15_000;
}

/** Generates one rewritten message, trying each configured model in turn. */
export async function generateRewrite(
  input: RewriteInput,
  deps: RewriteDeps = {},
): Promise<string> {
  const models = deps.models ?? resolveModelChain(process.env, deps.apiKey);
  const generate = deps.generate ?? defaultGenerate;
  const timeoutMs = deps.timeoutMs ?? configuredTimeoutMs();
  const prompt = buildRewritePrompt(input);

  return withModelFallback(
    models,
    async (entry) => {
      const result = await generate({
        modelId: entry.modelId,
        apiKey: entry.apiKey,
        system: SYSTEM_PROMPT,
        prompt,
        schema: MESSAGE_JSON_SCHEMA,
        abortSignal: AbortSignal.timeout(timeoutMs),
      });

      const message = result.object?.message?.trim();
      if (!message) throw new EmptyMessageError();
      return message;
    },
    { onRetry: deps.onRetry },
  );
}
