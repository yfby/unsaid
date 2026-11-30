import type { RewriteInput } from '../../shared/validation';

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

/** Human-readable situation label for history entries. */
export function scenarioLabel(
  input: Pick<RewriteInput, 'scenario' | 'customScenario'>,
): string {
  if (input.scenario === 'custom') {
    return input.customScenario?.trim() || 'Custom situation';
  }
  return capitalize(input.scenario);
}

/** Human-readable relationship label for history entries. */
export function relationshipLabel(
  input: Pick<RewriteInput, 'relationship' | 'customRelationship'>,
): string {
  if (input.relationship === 'other') {
    return input.customRelationship?.trim() || 'Other';
  }
  return capitalize(input.relationship);
}

/** Human-readable tone label for history entries. */
export function toneLabel(input: Pick<RewriteInput, 'tone' | 'customTone'>): string {
  if (input.tone === 'custom') {
    return input.customTone?.trim() || 'Custom tone';
  }
  return capitalize(input.tone);
}
