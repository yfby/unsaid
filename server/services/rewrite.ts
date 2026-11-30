import { generateObject as sdkGenerateObject, type LanguageModel } from 'ai';
import { z } from 'zod';
import type { RewriteInput } from '../../shared/validation';
import { SYSTEM_PROMPT, buildRewritePrompt } from '../prompts';
import { withModelFallback, type FallbackOptions } from './fallback';
import { resolveModelChain, type ModelEntry } from './models';

/** Exactly one field: the message the sender can copy and send. */
export const MESSAGE_SCHEMA = z.object({
  message: z.string().min(1).describe('The single message, ready to send as-is.'),
});

export type GenerateObjectFn = (options: {
  model: LanguageModel;
  system: string;
  prompt: string;
  schema: typeof MESSAGE_SCHEMA;
  maxRetries: number;
  abortSignal: AbortSignal;
}) => Promise<{ object: { message: string } }>;

const defaultGenerateObject: GenerateObjectFn = async (options) => {
  // generateObject enforces the schema; retry handling is owned by the chain.
  const result = await sdkGenerateObject(options);
  return { object: result.object };
};

export type RewriteDeps = {
  /** Injected in tests; defaults to UNSAID_MODEL + UNSAID_FALLBACK_MODELS. */
  models?: readonly ModelEntry[];
  /** Per-request user key (BYOK); replaces the server key when supplied. */
  apiKey?: string;
  generateObject?: GenerateObjectFn;
  timeoutMs?: number;
  onRetry?: FallbackOptions['onRetry'];
};

export class EmptyMessageError extends Error {
  readonly name = 'EmptyMessageError';
  constructor() {
    super('The model returned an empty message.');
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
  const generate = deps.generateObject ?? defaultGenerateObject;
  const timeoutMs = deps.timeoutMs ?? configuredTimeoutMs();
  const prompt = buildRewritePrompt(input);

  return withModelFallback(
    models,
    async (entry) => {
      const result = await generate({
        model: entry.model,
        system: SYSTEM_PROMPT,
        prompt,
        schema: MESSAGE_SCHEMA,
        maxRetries: 0,
        abortSignal: AbortSignal.timeout(timeoutMs),
      });

      const message = result.object?.message?.trim();
      if (!message) throw new EmptyMessageError();
      return message;
    },
    { onRetry: deps.onRetry },
  );
}
