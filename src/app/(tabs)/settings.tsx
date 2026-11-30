import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, ButtonRow, Card, Notice, Screen, SectionHeading, TextField } from '@/components/ui';
import { getApiBaseUrl } from '@/lib/api';
import { clearHistory } from '@/lib/history';
import { deleteGeminiApiKey, getGeminiApiKey, setGeminiApiKey } from '@/lib/user-key';

const USER_KEY_MAX_LENGTH = 200;

function validateKeyInput(value: string): string | null {
  const key = value.trim();
  if (!key) return 'Paste your Gemini API key first.';
  if (/\s/.test(key)) return 'The key must be on one line with no spaces.';
  if (key.length < 20 || key.length > USER_KEY_MAX_LENGTH) {
    return 'That key looks incomplete. Paste the full key from Google AI Studio.';
  }
  return null;
}

export default function SettingsScreen() {
  const [confirmClear, setConfirmClear] = useState(false);
  const [message, setMessage] = useState<{ text: string; tone: 'error' | 'info' } | null>(null);
  const [hasUserKey, setHasUserKey] = useState(false);
  const [keyInput, setKeyInput] = useState('');
  const [keyError, setKeyError] = useState<string | null>(null);
  const [keyBusy, setKeyBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void getGeminiApiKey()
      .then((key) => {
        if (active) setHasUserKey(Boolean(key));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  async function removeAll() {
    setConfirmClear(false);
    try {
      await clearHistory();
      setMessage({ text: 'History cleared from this device.', tone: 'info' });
    } catch {
      setMessage({ text: 'History could not be cleared. Please try again.', tone: 'error' });
    }
  }

  async function saveKey() {
    const error = validateKeyInput(keyInput);
    setKeyError(error);
    if (error) return;

    setKeyBusy(true);
    try {
      await setGeminiApiKey(keyInput);
      setKeyInput('');
      setHasUserKey(true);
      setMessage({ text: 'Your Gemini key is saved on this device.', tone: 'info' });
    } catch {
      setMessage({ text: 'That key could not be saved. Please try again.', tone: 'error' });
    } finally {
      setKeyBusy(false);
    }
  }

  async function removeKey() {
    setKeyBusy(true);
    try {
      await deleteGeminiApiKey();
      setHasUserKey(false);
      setKeyInput('');
      setMessage({ text: 'Your Gemini key was removed.', tone: 'info' });
    } catch {
      setMessage({ text: 'That key could not be removed. Please try again.', tone: 'error' });
    } finally {
      setKeyBusy(false);
    }
  }

  return (
    <Screen>
      <SectionHeading>Privacy</SectionHeading>
      <Card>
        <ThemedText>
          Unsaid has no accounts and no analytics. Your draft, intent, and the generated message are
          sent only to our server to write one message.
        </ThemedText>
        <ThemedText themeColor="textSecondary">
          By default, API keys stay on the server. If you add your own Gemini key, it is stored
          encrypted on this device and sent to our server with each request. It is never logged.
        </ThemedText>
        <ThemedText themeColor="textSecondary">
          Message history is stored locally with SQLite. Nothing is logged for content, and you can
          delete any message — or all of them — at any time.
        </ThemedText>
      </Card>

      <SectionHeading>Your Gemini key</SectionHeading>
      <Card>
        <ThemedText type="smallBold">Use your own quota (optional)</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          Create a Gemini API key in Google AI Studio and paste it here. Your key overrides our
          server key for your requests. Google sign-in does not create a Gemini key.
        </ThemedText>

        {Platform.OS === 'web' ? (
          <ThemedText type="small" themeColor="textSecondary">
            Saving your own key is available in the iOS and Android app only.
          </ThemedText>
        ) : (
          <>
            {hasUserKey ? (
              <ThemedText type="small" themeColor="textSecondary">
                A key is saved on this device.
              </ThemedText>
            ) : null}
            <TextField
              label="Gemini API key"
              optional
              value={keyInput}
              onChangeText={(value) => {
                setKeyInput(value);
                setKeyError(null);
              }}
              placeholder="Paste your key"
              error={keyError ?? undefined}
              secureTextEntry
              multiline={false}
              minHeight={52}
              maxLength={USER_KEY_MAX_LENGTH}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <ButtonRow>
              <Button label="Save key" onPress={() => void saveKey()} loading={keyBusy} disabled={keyBusy} />
              {hasUserKey ? (
                <Button
                  label="Remove key"
                  onPress={() => void removeKey()}
                  variant="ghost"
                  disabled={keyBusy}
                />
              ) : null}
            </ButtonRow>
          </>
        )}
      </Card>

      <SectionHeading>On this device</SectionHeading>
      <Card>
        <ThemedText type="smallBold">Rewrite service</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {getApiBaseUrl()}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          Leave EXPO_PUBLIC_API_BASE_URL unset for automatic resolution, or set it to override the proxy URL.
        </ThemedText>
      </Card>

      {message ? <Notice message={message.text} tone={message.tone} /> : null}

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
