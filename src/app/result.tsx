import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, Share } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import {
  Button,
  ButtonRow,
  Card,
  EmptyState,
  Notice,
  Screen,
} from '@/components/ui';
import { useRewrite } from '@/context/rewrite-context';
import { requestRewrite } from '@/lib/api';
import { saveHistory } from '@/lib/history';

export default function ResultScreen() {
  const { current, setCurrent } = useRewrite();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  if (!current) {
    return (
      <Screen>
        <EmptyState
          title="Nothing to show yet"
          description="Write a few words on the Compose tab and your message will appear here."
          actionLabel="Go to Compose"
          onAction={() => router.back()}
        />
      </Screen>
    );
  }

  async function regenerate() {
    if (!current) return;
    setBusy(true);
    setError(null);
    try {
      const message = await requestRewrite(current.input);
      const entry = await saveHistory(current.input, message).catch(() => null);
      setCurrent({ ...current, message, historyId: entry?.id });
      setCopied(false);
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    if (!current) return;
    await Clipboard.setStringAsync(current.message, { android: { isSensitive: true } });
    setCopied(true);
  }

  async function share() {
    if (!current || Platform.OS === 'web') return;
    try {
      await Share.share({ message: current.message });
    } catch {
      setError('The share sheet could not be opened. Please try again.');
    }
  }

  return (
    <Screen>
      <Card>
        <ThemedText style={{ fontSize: 19, lineHeight: 30 }}>{current.message}</ThemedText>
      </Card>

      {error ? <Notice message={error} onAction={regenerate} /> : null}

      <ButtonRow>
        <Button label={copied ? 'Copied' : 'Copy'} onPress={copy} variant="secondary" />
        {Platform.OS !== 'web' ? (
          <Button label="Share" onPress={share} variant="secondary" />
        ) : null}
      </ButtonRow>
      <ButtonRow>
        <Button
          label={busy ? 'Writing...' : 'Regenerate'}
          onPress={regenerate}
          variant="primary"
          loading={busy}
        />
        <Button label="Edit inputs" onPress={() => router.back()} variant="ghost" />
      </ButtonRow>
    </Screen>
  );
}
