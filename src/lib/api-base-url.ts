/**
 * Resolves the proxy URL without ever reading a secret. Expo inlines
 * `EXPO_PUBLIC_API_BASE_URL` into the bundle, so an explicit value always wins.
 * The fallbacks only make local development work without extra configuration.
 */

const DEFAULT_PORT = '3000';
const LOCALHOST_BASE_URL = `http://localhost:${DEFAULT_PORT}`;

export type ApiBaseUrlContext = {
  configured?: string | null;
  platform?: string | null;
  /** `Constants.expoConfig.hostUri`, for example `192.168.1.10:8081`. */
  hostUri?: string | null;
  /** Browser location on web, when available. */
  location?: { hostname: string; origin: string } | null;
  /** Development builds and Expo web dev server set this to true. */
  isDev?: boolean;
};

function normalize(value: string): string {
  return value.replace(/\/+$/, '');
}

function isLocalHost(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
}

/** The device dev server host is the LAN address a physical phone can reach. */
function fromDevServerHost(hostUri: string | null | undefined): string | null {
  if (!hostUri) return null;

  const withoutScheme = hostUri.replace(/^[a-z][a-z\d+.-]*:\/\//i, '').split('/')[0];
  const hostname = withoutScheme?.split(':')[0];
  if (!hostname || isLocalHost(hostname)) return null;

  return `http://${hostname}:${DEFAULT_PORT}`;
}

export function resolveApiBaseUrl(context: ApiBaseUrlContext = {}): string {
  const configured = context.configured?.trim();
  if (configured) return normalize(configured);

  if (context.platform === 'web') {
    const hostname = context.location?.hostname;
    if (context.isDev && hostname && !isLocalHost(hostname)) {
      return `http://${hostname}:${DEFAULT_PORT}`;
    }
    // A deployed web app and its Vercel function share an origin by default.
    if (!context.isDev && context.location?.origin) return normalize(context.location.origin);
    return LOCALHOST_BASE_URL;
  }

  return normalize(fromDevServerHost(context.hostUri) ?? LOCALHOST_BASE_URL);
}
