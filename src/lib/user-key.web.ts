/**
 * expo-secure-store is not available on web. BYOK is exposed only in the
 * native app, so these stubs keep imports safe in web bundles.
 */

export async function getGeminiApiKey(): Promise<string | null> {
  return null;
}

export async function setGeminiApiKey(): Promise<void> {
  throw new Error('Your own Gemini key can only be saved in the mobile app.');
}

export async function deleteGeminiApiKey(): Promise<void> {
  throw new Error('Your own Gemini key can only be removed in the mobile app.');
}
