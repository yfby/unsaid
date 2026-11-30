import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, ButtonRow, Card, EmptyState, Notice, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { clearHistory, deleteHistoryEntry, listHistory, type HistoryEntry } from '@/lib/history';

function formatDate(timestamp: number): string {
  return new Date(timestamp).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export default function HistoryScreen() {
  const theme = useTheme();
  const router = useRouter();
  const [entries, setEntries] = useState<HistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<number | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setEntries(await listHistory());
      setError(null);
    } catch {
      setError('Your history could not be loaded. Please try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function remove(id: number) {
    setPendingDelete(null);
    try {
      await deleteHistoryEntry(id);
      setEntries((current) => current.filter((entry) => entry.id !== id));
    } catch {
      setError('That message could not be deleted. Please try again.');
    }
  }

  async function removeAll() {
    setConfirmClear(false);
    try {
      await clearHistory();
      setEntries([]);
    } catch {
      setError('History could not be cleared. Please try again.');
    }
  }

  return (
    <Screen>
      <ThemedText type="small" themeColor="textSecondary">
        Messages are stored only on this device.
      </ThemedText>

      {loading ? <ActivityIndicator color={theme.accent} /> : null}
      {error ? <Notice message={error} onAction={() => void load()} /> : null}

      {!loading && entries.length === 0 && !error ? (
        <EmptyState
          title="No history yet"
          description="Messages you write will show up here so you can find them again."
        />
      ) : null}

      {entries.map((entry) => (
        <Card key={entry.id} style={styles.card}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Open message from ${formatDate(entry.createdAt)}`}
            onPress={() => router.push({ pathname: '/history/[id]', params: { id: String(entry.id) } })}
            style={({ pressed }) => [styles.entryMain, { opacity: pressed ? 0.65 : 1 }]}>
            <ThemedText type="smallBold">{formatDate(entry.createdAt)}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {capitalize(entry.scenario)} · {entry.relationship} · {entry.tone}
            </ThemedText>
            <ThemedText numberOfLines={3}>{entry.message}</ThemedText>
          </Pressable>

          {pendingDelete === entry.id ? (
            <ButtonRow>
              <Button label="Confirm delete" onPress={() => void remove(entry.id)} variant="secondary" />
              <Button label="Cancel" onPress={() => setPendingDelete(null)} variant="ghost" />
            </ButtonRow>
          ) : (
            <Pressable
              accessibilityRole="button"
              onPress={() => setPendingDelete(entry.id)}
              style={({ pressed }) => [styles.deleteLink, { opacity: pressed ? 0.6 : 1 }]}>
              <ThemedText type="small" style={{ color: theme.danger }}>
                Delete
              </ThemedText>
            </Pressable>
          )}
        </Card>
      ))}

      {entries.length > 0 ? (
        <Card>
          <ThemedText type="smallBold">Clear everything</ThemedText>
          {confirmClear ? (
            <ButtonRow>
              <Button label="Yes, clear all" onPress={() => void removeAll()} variant="secondary" />
              <Button label="Cancel" onPress={() => setConfirmClear(false)} variant="ghost" />
            </ButtonRow>
          ) : (
            <Button label="Clear all history" onPress={() => setConfirmClear(true)} variant="ghost" />
          )}
        </Card>
      ) : null}
    </Screen>
  );
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

const styles = StyleSheet.create({
  card: { gap: Spacing.two },
  entryMain: { gap: 6 },
  deleteLink: { alignSelf: 'flex-start', paddingVertical: Spacing.one },
});
