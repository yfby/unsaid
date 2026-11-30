import * as SecureStore from 'expo-secure-store';

const USER_KEY_STORAGE_KEY = 'unsaid.geminiApiKey';

/** Reads a user-supplied Gemini key from encrypted device storage. */
export async function getGeminiApiKey(): Promise<string | null> {
  return SecureStore.getItemAsync(USER_KEY_STORAGE_KEY, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

/** Stores a user-supplied Gemini key in encrypted device storage. */
export async function setGeminiApiKey(value: string): Promise<void> {
  const key = value.trim();
  if (!key || key.length > 200 || /\s/.test(key)) {
    throw new Error('That key does not look like a Gemini API key.');
  }
  await SecureStore.setItemAsync(USER_KEY_STORAGE_KEY, key, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

export async function deleteGeminiApiKey(): Promise<void> {
  await SecureStore.deleteItemAsync(USER_KEY_STORAGE_KEY);
}
