import { describe, expect, it } from 'vitest';
import {
  MAX_FIELD_LENGTH,
  validateRewriteInput,
  type RewriteInput,
} from '../shared/validation';

const base = {
  scenario: 'boundary',
  relationship: 'friend',
  tone: 'neutral',
} as const;

describe('validateRewriteInput', () => {
  it('accepts a draft without an intent and trims whitespace', () => {
    const result = validateRewriteInput({ ...base, draft: '  Stop asking me.  ' });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual({ ...base, draft: 'Stop asking me.' });
    }
  });

  it('accepts an intent without a draft, and both together', () => {
    const intentOnly = validateRewriteInput({ ...base, intent: ' decline Friday drinks ' });
    expect(intentOnly.success).toBe(true);

    const both = validateRewriteInput({ ...base, draft: 'No.', intent: 'decline politely' });
    expect(both.success).toBe(true);
    if (both.success) {
      expect(both.data.draft).toBe('No.');
      expect(both.data.intent).toBe('decline politely');
    }
  });

  it('defaults a missing tone to neutral', () => {
    const result = validateRewriteInput({ scenario: 'decline', relationship: 'friend', draft: 'No' });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.tone).toBe('neutral');
  });

  it('requires at least one of draft or intent', () => {
    const result = validateRewriteInput(base);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.errors.form).toMatch(/draft or describe/i);
    }
  });

  it('treats whitespace-only draft and intent as missing', () => {
    const result = validateRewriteInput({ ...base, draft: '   ', intent: '\n\t' });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.errors.form).toBeTruthy();
  });

  it('enforces the per-field character limit', () => {
    const long = 'x'.repeat(MAX_FIELD_LENGTH + 1);
    const result = validateRewriteInput({ ...base, draft: long, intent: long });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.errors.draft).toMatch(/2000 characters or fewer/);
      expect(result.errors.intent).toMatch(/2000 characters or fewer/);
    }
  });

  it('accepts exactly the maximum length', () => {
    const result = validateRewriteInput({ ...base, draft: 'x'.repeat(MAX_FIELD_LENGTH) });
    expect(result.success).toBe(true);
  });

  it('rejects unknown enum values with field errors', () => {
    const result = validateRewriteInput({
      scenario: 'apologize',
      relationship: 'stranger',
      tone: 'sarcastic',
      draft: 'Hello',
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.errors.scenario).toBeTruthy();
      expect(result.errors.relationship).toBeTruthy();
      expect(result.errors.tone).toBeTruthy();
    }
  });

  it('rejects non-string draft values and non-object bodies', () => {
    expect(validateRewriteInput({ ...base, draft: 42 }).success).toBe(false);
    expect(validateRewriteInput('hello').success).toBe(false);
    expect(validateRewriteInput(null).success).toBe(false);
  });

  it('preserves a valid input unchanged for the service layer', () => {
    const input: RewriteInput = {
      scenario: 'disappointment',
      relationship: 'colleague',
      tone: 'gentle',
      intent: 'tell them I am disappointed',
    };
    const result = validateRewriteInput(input);
    expect(result).toEqual({ success: true, data: input });
  });
});
