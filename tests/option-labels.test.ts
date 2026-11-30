import { describe, expect, it } from 'vitest';
import { relationshipLabel, scenarioLabel, toneLabel } from '../src/lib/option-labels';

describe('option labels', () => {
  it('uses custom scenario text with a fallback', () => {
    expect(
      scenarioLabel({
        scenario: 'custom',
        customScenario: 'ask my landlord for more time to pay rent',
      }),
    ).toBe('ask my landlord for more time to pay rent');
    expect(scenarioLabel({ scenario: 'custom' })).toBe('Custom situation');
  });

  it('uses custom relationship text with a fallback', () => {
    expect(relationshipLabel({ relationship: 'other', customRelationship: 'landlord' })).toBe(
      'landlord',
    );
    expect(relationshipLabel({ relationship: 'other' })).toBe('Other');
  });

  it('uses custom tone text with a fallback', () => {
    expect(toneLabel({ tone: 'custom', customTone: 'polite but direct' })).toBe('polite but direct');
    expect(toneLabel({ tone: 'custom' })).toBe('Custom tone');
  });

  it('capitalizes preset options', () => {
    expect(scenarioLabel({ scenario: 'boundary' })).toBe('Boundary');
    expect(relationshipLabel({ relationship: 'colleague' })).toBe('Colleague');
    expect(toneLabel({ tone: 'gentle' })).toBe('Gentle');
  });
});
