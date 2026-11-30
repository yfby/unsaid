import { router } from 'expo-router';
import { useState } from 'react';

import { Button, ChoiceGroup, Notice, Screen, SectionHeading, TextField } from '@/components/ui';
import { ThemedText } from '@/components/themed-text';
import { useRewrite } from '@/context/rewrite-context';
import { ApiError, requestRewrite } from '@/lib/api';
import { saveHistory } from '@/lib/history';
import {
  MAX_CUSTOM_RELATIONSHIP_LENGTH,
  MAX_CUSTOM_SCENARIO_LENGTH,
  MAX_CUSTOM_TONE_LENGTH,
  MAX_FIELD_LENGTH,
  RELATIONSHIPS,
  SCENARIOS,
  TONES,
  validateRewriteInput,
  type FieldErrors,
  type Relationship,
  type Scenario,
  type Tone,
} from '../../../shared/validation';

export default function ComposeScreen() {
  const { setCurrent } = useRewrite();
  const [scenario, setScenario] = useState<Scenario>('decline');
  const [customScenario, setCustomScenario] = useState('');
  const [relationship, setRelationship] = useState<Relationship>('colleague');
  const [customRelationship, setCustomRelationship] = useState('');
  const [tone, setTone] = useState<Tone>('neutral');
  const [customTone, setCustomTone] = useState('');
  const [draft, setDraft] = useState('');
  const [intent, setIntent] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [requestError, setRequestError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function rewrite() {
    const validation = validateRewriteInput({
      scenario,
      customScenario,
      relationship,
      customRelationship,
      tone,
      customTone,
      draft,
      intent,
    });
    if (!validation.success) {
      setErrors(validation.errors);
      return;
    }

    setErrors({});
    setRequestError(null);
    setBusy(true);

    try {
      const message = await requestRewrite(validation.data);
      const entry = await saveHistory(validation.data, message).catch(() => null);
      setCurrent({ input: validation.data, message, historyId: entry?.id });
      router.push('/result');
    } catch (error: unknown) {
      if (error instanceof ApiError && error.fields) setErrors(error.fields);
      setRequestError(error instanceof Error ? error.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <ThemedText type="small" themeColor="textSecondary">
        One request. One message you can send as-is. No threads, no follow-ups.
      </ThemedText>

      <SectionHeading>The situation</SectionHeading>
      <ChoiceGroup
        label="What are you doing?"
        options={SCENARIOS}
        value={scenario}
        onChange={(value) => {
          setScenario(value);
          if (value !== 'custom') setCustomScenario('');
        }}
        error={errors.scenario}
      />
      {scenario === 'custom' ? (
        <TextField
          label="Your situation"
          value={customScenario}
          onChangeText={setCustomScenario}
          placeholder="Ask my landlord for more time to pay rent..."
          error={errors.customScenario}
          maxLength={MAX_CUSTOM_SCENARIO_LENGTH}
          multiline={false}
        />
      ) : null}
      <ChoiceGroup
        label="Who is it for?"
        options={RELATIONSHIPS}
        value={relationship}
        onChange={(value) => {
          setRelationship(value);
          if (value !== 'other') setCustomRelationship('');
        }}
        error={errors.relationship}
      />
      {relationship === 'other' ? (
        <TextField
          label="Your relationship"
          value={customRelationship}
          onChangeText={setCustomRelationship}
          placeholder="e.g. landlord, neighbor, ex-classmate..."
          error={errors.customRelationship}
          maxLength={MAX_CUSTOM_RELATIONSHIP_LENGTH}
          multiline={false}
        />
      ) : null}
      <ChoiceGroup
        label="Tone"
        options={TONES}
        value={tone}
        onChange={(value) => {
          setTone(value);
          if (value !== 'custom') setCustomTone('');
        }}
        error={errors.tone}
      />
      {tone === 'custom' ? (
        <TextField
          label="Your tone"
          value={customTone}
          onChangeText={setCustomTone}
          placeholder="e.g. warm but direct, playful, matter-of-fact..."
          error={errors.customTone}
          maxLength={MAX_CUSTOM_TONE_LENGTH}
          multiline={false}
        />
      ) : null}

      <SectionHeading>Your words</SectionHeading>
      <TextField
        label="Draft"
        optional
        value={draft}
        onChangeText={setDraft}
        placeholder="Paste what you were going to say..."
        error={errors.draft}
        maxLength={MAX_FIELD_LENGTH}
        minHeight={120}
      />
      <TextField
        label="Intent"
        optional
        value={intent}
        onChangeText={setIntent}
        placeholder="Or describe what you want to say..."
        error={errors.intent}
        maxLength={MAX_FIELD_LENGTH}
        minHeight={96}
      />
      <ThemedText type="small" themeColor="textSecondary">
        Write a draft, an intent, or both. You need at least one.
      </ThemedText>

      {errors.form || requestError ? (
        <Notice message={requestError ?? errors.form ?? ''} onAction={rewrite} />
      ) : null}

      <Button label={busy ? 'Writing...' : 'Rewrite message'} onPress={rewrite} loading={busy} />
    </Screen>
  );
}
