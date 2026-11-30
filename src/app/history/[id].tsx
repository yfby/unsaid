import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Share } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, ButtonRow, Card, Notice, Screen } from '@/components/ui';
import { useTheme } from '@/hooks/use-theme';
import { deleteHistoryEntry, getHistoryEntry, type HistoryEntry } from '@/lib/history';
import { relationshipLabel, scenarioLabel, toneLabel } from '@/lib/option-labels';

export default function HistoryDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const theme = useTheme();
  const [entry, setEntry] = useState<HistoryEntry | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      const numericId = Number(id);
      if (!Number.isInteger(numericId)) {
        setError('That message could not be found.');
        setLoading(false);
        return;
      }
      try {
        const found = await getHistoryEntry(numericId);
        if (active) setEntry(found);
      } catch {
        if (active) setError('That message could not be loaded. Please try again.');
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [id]);

  async function remove() {
    if (!entry) return;
    try {
      await deleteHistoryEntry(entry.id);
      router.back();
    } catch {
      setError('That message could not be deleted. Please try again.');
      setConfirmDelete(false);
    }
  }

  async function copy() {
    if (!entry) return;
    await Clipboard.setStringAsync(entry.message, { android: { isSensitive: true } });
    setCopied(true);
  }

  async function share() {
    if (!entry || Platform.OS === 'web') return;
    try {
      await Share.share({ message: entry.message });
    } catch {
      setError('The share sheet could not be opened. Please try again.');
    }
  }

  if (loading) return <Screen><ActivityIndicator color={theme.accent} /></Screen>;

  return (
    <Screen>
      {error ? <Notice message={error} /> : null}

      {!entry && !error ? (
        <ThemedText themeColor="textSecondary">That message is no longer on this device.</ThemedText>
      ) : null}

      {entry ? (
        <>
          <ThemedText type="small" themeColor="textSecondary">
            {new Date(entry.createdAt).toLocaleString()}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {scenarioLabel(entry)} · {relationshipLabel(entry)} · {toneLabel(entry)}
          </ThemedText>
          <Card>
            <ThemedText style={{ fontSize: 19, lineHeight: 30 }}>{entry.message}</ThemedText>
          </Card>

          <ButtonRow>
            <Button label={copied ? 'Copied' : 'Copy'} onPress={copy} variant="secondary" />
            {Platform.OS !== 'web' ? (
              <Button label="Share" onPress={share} variant="secondary" />
            ) : null}
          </ButtonRow>

          {confirmDelete ? (
            <ButtonRow>
              <Button label="Confirm delete" onPress={remove} variant="secondary" />
              <Button label="Cancel" onPress={() => setConfirmDelete(false)} variant="ghost" />
            </ButtonRow>
          ) : (
            <Button label="Delete message" onPress={() => setConfirmDelete(true)} variant="ghost" />
          )}
        </>
      ) : null}
    </Screen>
  );
}
