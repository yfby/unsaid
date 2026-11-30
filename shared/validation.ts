/**
 * Validation shared by the Expo app and the API proxy.
 * Keep this file framework-free so both runtimes can import it.
 */

export const CORE_SCENARIOS = ['decline', 'boundary', 'disappointment'] as const;
export const SCENARIOS = [...CORE_SCENARIOS, 'custom'] as const;
export const RELATIONSHIPS = ['colleague', 'family', 'friend', 'partner', 'other'] as const;
export const TONES = ['gentle', 'neutral', 'firm', 'custom'] as const;

export const MAX_FIELD_LENGTH = 2000;
export const MAX_CUSTOM_SCENARIO_LENGTH = 120;
export const MAX_CUSTOM_RELATIONSHIP_LENGTH = 80;
export const MAX_CUSTOM_TONE_LENGTH = 80;

/** Shared so the client can explain a rejected BYOK key without a new wire code. */
export const USER_KEY_REJECTED_MESSAGE =
  'Your Gemini key was not accepted. Check it in Settings and try again.';

export type Scenario = (typeof SCENARIOS)[number];
export type Relationship = (typeof RELATIONSHIPS)[number];
export type Tone = (typeof TONES)[number];

export type RewriteInput = {
  scenario: Scenario;
  /** Required when `scenario` is `custom`. */
  customScenario?: string;
  relationship: Relationship;
  /** Required when `relationship` is `other`. */
  customRelationship?: string;
  tone: Tone;
  /** Required when `tone` is `custom`. */
  customTone?: string;
  draft?: string;
  intent?: string;
};

export type ValidationField =
  | 'scenario'
  | 'customScenario'
  | 'relationship'
  | 'customRelationship'
  | 'tone'
  | 'customTone'
  | 'draft'
  | 'intent'
  | 'form';
export type FieldErrors = Partial<Record<ValidationField, string>>;

export type ValidationResult =
  | { success: true; data: RewriteInput }
  | { success: false; errors: FieldErrors };

type CustomTextField = {
  key: 'customScenario' | 'customRelationship' | 'customTone';
  label: string;
  maxLength: number;
};

function isOneOf<T extends string>(allowed: readonly T[], value: unknown): value is T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value);
}

function optionalText(value: unknown): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string') return undefined;
  return value.trim() || undefined;
}

function readCustomText(
  raw: Record<string, unknown>,
  field: CustomTextField,
  enabled: boolean,
): { value?: string; error?: string } {
  if (!enabled) return {};

  const supplied = raw[field.key];
  if (supplied !== undefined && supplied !== null && typeof supplied !== 'string') {
    return { error: `Describe the ${field.label} using text.` };
  }

  const value = optionalText(supplied);
  if (!value) return { error: `Describe your ${field.label}.` };
  if (value.length > field.maxLength) {
    return { error: `Keep this to ${field.maxLength} characters or fewer.` };
  }
  return { value };
}

/**
 * Validates and normalizes a rewrite request. Whitespace-only text values are
 * treated as absent. Returns field-specific messages for inline UI.
 */
export function validateRewriteInput(value: unknown): ValidationResult {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return { success: false, errors: { form: 'Please provide the details for your message.' } };
  }

  const raw = value as Record<string, unknown>;
  const errors: FieldErrors = {};

  const scenarioValid = isOneOf(SCENARIOS, raw.scenario);
  if (!scenarioValid) errors.scenario = 'Choose a scenario.';

  const customScenario = readCustomText(
    raw,
    { key: 'customScenario', label: 'situation', maxLength: MAX_CUSTOM_SCENARIO_LENGTH },
    raw.scenario === 'custom',
  );
  if (customScenario.error) errors.customScenario = customScenario.error;

  if (!isOneOf(RELATIONSHIPS, raw.relationship)) {
    errors.relationship = 'Choose a relationship.';
  }
  const customRelationship = readCustomText(
    raw,
    { key: 'customRelationship', label: 'relationship', maxLength: MAX_CUSTOM_RELATIONSHIP_LENGTH },
    raw.relationship === 'other',
  );
  if (customRelationship.error) errors.customRelationship = customRelationship.error;

  // Tone is optional on the wire and defaults to neutral.
  const tone: Tone = raw.tone === undefined || raw.tone === null || raw.tone === ''
    ? 'neutral'
    : raw.tone as Tone;
  if (!isOneOf(TONES, tone)) errors.tone = 'Choose a tone.';
  const customTone = readCustomText(
    raw,
    { key: 'customTone', label: 'tone', maxLength: MAX_CUSTOM_TONE_LENGTH },
    tone === 'custom',
  );
  if (customTone.error) errors.customTone = customTone.error;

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
      ...(customScenario.value ? { customScenario: customScenario.value } : {}),
      relationship: raw.relationship as Relationship,
      ...(customRelationship.value ? { customRelationship: customRelationship.value } : {}),
      tone,
      ...(customTone.value ? { customTone: customTone.value } : {}),
      ...(draft ? { draft } : {}),
      ...(intent ? { intent } : {}),
    },
  };
}
