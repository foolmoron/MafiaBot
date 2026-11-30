import { normalizeIp } from './allowlist.js';

const DEFAULT_IDENTITY_SALT = 'mafiabot-ip-username-v1';

/**
 * Derives a stable, opaque player ID from a client's IP address and username.
 * Raw IP addresses are hashed with SHA-256 and never exposed to clients or game state.
 */
export async function deriveIpUsernamePlayerId(
  clientIp: string,
  username: string,
  salt = DEFAULT_IDENTITY_SALT,
): Promise<string> {
  const normalizedIp = normalizeIp(clientIp);
  const normalizedName = username.trim().toLowerCase();
  const payload = `${salt}:${normalizedIp}:${normalizedName}`;
  const encoded = new TextEncoder().encode(payload);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  const bytes = new Uint8Array(digest);

  let hex = '';
  for (let i = 0; i < 8; i += 1) {
    hex += (bytes[i] ?? 0).toString(16).padStart(2, '0');
  }
  return `u_${hex}`;
}
