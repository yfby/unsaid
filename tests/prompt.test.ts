import { describe, expect, it } from 'vitest';
import { FEW_SHOT_EXAMPLES, SYSTEM_PROMPT, buildRewritePrompt } from '../server/prompts';

describe('prompt builder', () => {
  it('includes the core instructions in the system prompt', () => {
    for (const phrase of [
      'ONE message the person can send as-is',
      'Do not soften a boundary into something negotiable',
      'Remove rudeness, sarcasm, blame, and ambiguity',
      '1 to 4 sentences',
      'Do not invent facts, reasons, or commitments',
      'no quotes, preamble, or commentary',
      'If a draft is provided, polish it',
      'If only an intent is provided, write the message from scratch',
    ]) {
      expect(SYSTEM_PROMPT).toContain(phrase);
    }
  });

  it('includes all five few-shot examples with their expected messages', () => {
    expect(FEW_SHOT_EXAMPLES).toHaveLength(5);
    for (const example of FEW_SHOT_EXAMPLES) {
      expect(SYSTEM_PROMPT).toContain(example.message);
    }
  });

  it('puts scenario, relationship, tone, draft and intent into the user prompt', () => {
    const prompt = buildRewritePrompt({
      scenario: 'boundary',
      relationship: 'family',
      tone: 'firm',
      draft: 'Stop asking me to babysit.',
      intent: 'set a weekend boundary',
    });

    expect(prompt).toContain('Scenario: boundary');
    expect(prompt).toContain('Relationship: family');
    expect(prompt).toContain('Tone: firm');
    expect(prompt).toContain('<draft>\nStop asking me to babysit.\n</draft>');
    expect(prompt).toContain('<intent>\nset a weekend boundary\n</intent>');
  });

  it('omits the tag for a field that was not provided', () => {
    const prompt = buildRewritePrompt({
      scenario: 'decline',
      relationship: 'colleague',
      tone: 'gentle',
      intent: 'decline Friday drinks',
    });

    expect(prompt).toContain('<intent>');
    expect(prompt).not.toContain('<draft>');
  });

  it('does not ask for alternatives or explanations', () => {
    expect(buildRewritePrompt({
      scenario: 'decline',
      relationship: 'friend',
      tone: 'neutral',
      intent: 'say no',
    })).toContain('Return only that message');
    expect(SYSTEM_PROMPT.toLowerCase()).not.toContain('alternative');
  });
});
