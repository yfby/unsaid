import { useState } from 'react';

import { ThemedText } from '@/components/themed-text';
import { Button, ButtonRow, Card, Notice, Screen, SectionHeading } from '@/components/ui';
import { getApiBaseUrl } from '@/lib/api';
import { clearHistory } from '@/lib/history';

export default function SettingsScreen() {
  const [confirmClear, setConfirmClear] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function removeAll() {
    setConfirmClear(false);
    try {
      await clearHistory();
      setMessage('History cleared from this device.');
    } catch {
      setMessage('History could not be cleared. Please try again.');
    }
  }

  return (
    <Screen>
      <SectionHeading>Privacy</SectionHeading>
      <Card>
        <ThemedText>
          Unsaid has no accounts and no analytics. Your draft, intent, and the generated message are
          sent only to our server to write one message. API keys stay on the server and are never in
          the app.
        </ThemedText>
        <ThemedText themeColor="textSecondary">
          Message history is stored locally with SQLite. Nothing is logged for content, and you can
          delete any message — or all of them — at any time.
        </ThemedText>
      </Card>

      <SectionHeading>On this device</SectionHeading>
      <Card>
        <ThemedText type="smallBold">Rewrite service</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {getApiBaseUrl()}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          Set EXPO_PUBLIC_API_BASE_URL in your .env to point the app at your proxy.
        </ThemedText>
      </Card>

      {message ? <Notice message={message} tone="info" /> : null}

      <Card>
        <ThemedText type="smallBold">Delete local history</ThemedText>
        {confirmClear ? (
          <ButtonRow>
            <Button label="Yes, clear all" onPress={() => void removeAll()} variant="secondary" />
            <Button label="Cancel" onPress={() => setConfirmClear(false)} variant="ghost" />
          </ButtonRow>
        ) : (
          <Button label="Clear all history" onPress={() => setConfirmClear(true)} variant="ghost" />
        )}
      </Card>
    </Screen>
  );
}
