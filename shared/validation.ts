/**
 * Validation shared by the Expo app and the API proxy.
 * Keep this file framework-free so both runtimes can import it.
 */

export const SCENARIOS = ['decline', 'boundary', 'disappointment'] as const;
export const RELATIONSHIPS = ['colleague', 'family', 'friend', 'partner', 'other'] as const;
export const TONES = ['gentle', 'neutral', 'firm'] as const;

export const MAX_FIELD_LENGTH = 2000;

export type Scenario = (typeof SCENARIOS)[number];
export type Relationship = (typeof RELATIONSHIPS)[number];
export type Tone = (typeof TONES)[number];

export type RewriteInput = {
  scenario: Scenario;
  relationship: Relationship;
  tone: Tone;
  draft?: string;
  intent?: string;
};

export type ValidationField = 'scenario' | 'relationship' | 'tone' | 'draft' | 'intent' | 'form';
export type FieldErrors = Partial<Record<ValidationField, string>>;

export type ValidationResult =
  | { success: true; data: RewriteInput }
  | { success: false; errors: FieldErrors };

function isOneOf<T extends string>(allowed: readonly T[], value: unknown): value is T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value);
}

function optionalText(value: unknown): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string') return undefined;
  return value.trim() || undefined;
}

/**
 * Validates and normalizes a rewrite request. Whitespace-only draft/intent
 * values are treated as absent. Returns field-specific messages for inline UI.
 */
export function validateRewriteInput(value: unknown): ValidationResult {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return { success: false, errors: { form: 'Please provide the details for your message.' } };
  }

  const raw = value as Record<string, unknown>;
  const errors: FieldErrors = {};

  if (!isOneOf(SCENARIOS, raw.scenario)) {
    errors.scenario = 'Choose a scenario.';
  }
  if (!isOneOf(RELATIONSHIPS, raw.relationship)) {
    errors.relationship = 'Choose a relationship.';
  }
  // Tone is optional on the wire and defaults to neutral.
  const tone: Tone = raw.tone === undefined || raw.tone === null || raw.tone === ''
    ? 'neutral'
    : raw.tone as Tone;
  if (!isOneOf(TONES, tone)) {
    errors.tone = 'Choose a tone.';
  }

  const draft = optionalText(raw.draft);
  const intent = optionalText(raw.intent);

  if (raw.draft !== undefined && raw.draft !== null && typeof raw.draft !== 'string') {
    errors.draft = 'Draft must be text.';
  } else if (typeof raw.draft === 'string' && raw.draft.length > MAX_FIELD_LENGTH) {
    errors.draft = `Draft must be ${MAX_FIELD_LENGTH} characters or fewer.`;
  }

  if (raw.intent !== undefined && raw.intent !== null && typeof raw.intent !== 'string') {
    errors.intent = 'Intent must be text.';
  } else if (typeof raw.intent === 'string' && raw.intent.length > MAX_FIELD_LENGTH) {
    errors.intent = `Intent must be ${MAX_FIELD_LENGTH} characters or fewer.`;
  }

  if (!errors.draft && !errors.intent && !draft && !intent) {
    errors.form = 'Write a draft or describe what you want to say.';
  }

  if (Object.keys(errors).length > 0) {
    return { success: false, errors };
  }

  return {
    success: true,
    data: {
      scenario: raw.scenario as Scenario,
      relationship: raw.relationship as Relationship,
      tone,
      ...(draft ? { draft } : {}),
      ...(intent ? { intent } : {}),
    },
  };
}
