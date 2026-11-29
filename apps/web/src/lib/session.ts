const TOKEN_KEY = 'mafiabot_session_token';
const NAME_KEY = 'mafiabot_screen_name';

export function getOrCreateSessionToken(): string {
  const existing = window.localStorage.getItem(TOKEN_KEY);
  if (existing && existing.length > 0) {
    return existing;
  }
  const token = crypto.randomUUID();
  window.localStorage.setItem(TOKEN_KEY, token);
  return token;
}

export function getStoredScreenName(): string {
  return window.localStorage.getItem(NAME_KEY) ?? '';
}

export function setStoredScreenName(name: string): void {
  const trimmed = name.trim();
  if (trimmed.length > 0) {
    window.localStorage.setItem(NAME_KEY, trimmed);
  }
}

export function clearStoredScreenName(): void {
  window.localStorage.removeItem(NAME_KEY);
}
