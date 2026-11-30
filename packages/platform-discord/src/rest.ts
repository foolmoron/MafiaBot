import type {
  ChannelPermissions,
  ChannelService,
  CreateChannelSpec,
  PlatformChannelId,
  PlatformUserId,
  RenderedMessage,
} from '@mafiabot/platform-core';
import { hasProp, isObj } from '@mafiabot/utils';

const DISCORD_API_BASE = 'https://discord.com/api/v10';
const VIEW_CHANNEL_BIT = 1n << 10n;
const SEND_MESSAGES_BIT = 1n << 11n;
const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_MAX_RETRY_AFTER_MS = 5000;
const DEFAULT_RETRY_AFTER_MS = 1000;

export type DiscordRateLimitReason = 'retries_exhausted' | 'retry_after_exceeded';

export interface DiscordApiErrorOptions {
  readonly message: string;
  readonly status: number;
  readonly method: string;
  readonly path: string;
  readonly code?: number | undefined;
  readonly discordMessage?: string | undefined;
}

export class DiscordApiError extends Error {
  readonly status: number;
  readonly method: string;
  readonly path: string;
  readonly code?: number | undefined;
  readonly discordMessage?: string | undefined;

  constructor(options: DiscordApiErrorOptions) {
    super(options.message);
    this.name = 'DiscordApiError';
    this.status = options.status;
    this.method = options.method;
    this.path = options.path;
    this.code = options.code;
    this.discordMessage = options.discordMessage;
  }
}

export interface DiscordRateLimitErrorOptions extends DiscordApiErrorOptions {
  readonly retryAfterMs: number;
  readonly global: boolean;
  readonly reason: DiscordRateLimitReason;
}

export class DiscordRateLimitError extends DiscordApiError {
  readonly retryAfterMs: number;
  readonly global: boolean;
  readonly reason: DiscordRateLimitReason;

  constructor(options: DiscordRateLimitErrorOptions) {
    super(options);
    this.name = 'DiscordRateLimitError';
    this.retryAfterMs = options.retryAfterMs;
    this.global = options.global;
    this.reason = options.reason;
  }
}

export interface DiscordRestConfig {
  readonly botToken?: string | undefined;
  readonly guildId?: string | undefined;
  readonly fetchImpl?: typeof fetch | undefined;
  readonly maxRetries?: number | undefined;
  readonly maxRetryAfterMs?: number | undefined;
  readonly sleep?: ((ms: number) => Promise<void>) | undefined;
  readonly now?: (() => number) | undefined;
}

interface ParsedDiscordError {
  readonly code?: number | undefined;
  readonly discordMessage?: string | undefined;
  readonly retryAfterMs: number;
  readonly global: boolean;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function parseRetryAfterHeaderMs(headerValue: string | null, nowMs: number): number | undefined {
  if (!headerValue) {
    return undefined;
  }
  const trimmed = headerValue.trim();
  if (trimmed.length === 0) {
    return undefined;
  }
  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    const seconds = Number(trimmed);
    return Number.isFinite(seconds) && seconds >= 0 ? Math.ceil(seconds * 1000) : undefined;
  }
  const parsedDateMs = Date.parse(trimmed);
  if (!Number.isNaN(parsedDateMs)) {
    return Math.max(0, parsedDateMs - nowMs);
  }
  return undefined;
}

async function parseDiscordErrorResponse(
  response: Response,
  nowMs: number,
): Promise<ParsedDiscordError> {
  let rawText = '';
  try {
    rawText = await response.text();
  } catch {
    rawText = '';
  }

  let parsed: unknown;
  if (rawText.length > 0) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = undefined;
    }
  }

  const discordMessage =
    isObj(parsed) && hasProp(parsed, 'message', 'string') && parsed.message.length > 0
      ? parsed.message
      : undefined;
  const code =
    isObj(parsed) && hasProp(parsed, 'code', 'number') && Number.isFinite(parsed.code)
      ? parsed.code
      : undefined;
  const bodyGlobal = isObj(parsed) && hasProp(parsed, 'global', 'boolean') ? parsed.global : false;
  const bodyRetryAfterMs =
    isObj(parsed) &&
    hasProp(parsed, 'retry_after', 'number') &&
    Number.isFinite(parsed.retry_after) &&
    parsed.retry_after >= 0
      ? Math.ceil(parsed.retry_after * 1000)
      : undefined;

  const headerRetryAfterMs = parseRetryAfterHeaderMs(response.headers.get('Retry-After'), nowMs);
  const retryAfterMs = bodyRetryAfterMs ?? headerRetryAfterMs ?? DEFAULT_RETRY_AFTER_MS;
  const global = bodyGlobal || response.headers.get('X-RateLimit-Global')?.toLowerCase() === 'true';

  return {
    code,
    discordMessage,
    retryAfterMs,
    global,
  };
}

function buildPermissionBits(perms: ChannelPermissions): { allow: string; deny: string } {
  let allow = 0n;
  let deny = 0n;

  if (perms.read === true) {
    allow |= VIEW_CHANNEL_BIT;
  } else if (perms.read === false) {
    deny |= VIEW_CHANNEL_BIT;
  }

  if (perms.write === true) {
    allow |= SEND_MESSAGES_BIT;
  } else if (perms.write === false) {
    deny |= SEND_MESSAGES_BIT;
  }

  return { allow: allow.toString(), deny: deny.toString() };
}

function extractChannelId(result: unknown, context: string): string {
  if (isObj(result) && hasProp(result, 'id', 'string') && result.id.length > 0) {
    return result.id;
  }
  throw new Error(`Discord ${context} channel creation did not return a channel id`);
}

export function createDiscordChannelService(config: DiscordRestConfig): ChannelService {
  const fetchFn = config.fetchImpl ?? fetch;
  const maxRetries = Math.max(0, Math.floor(config.maxRetries ?? DEFAULT_MAX_RETRIES));
  const maxRetryAfterMs = Math.max(0, config.maxRetryAfterMs ?? DEFAULT_MAX_RETRY_AFTER_MS);
  const sleepFn = config.sleep ?? defaultSleep;
  const nowFn = config.now ?? (() => Date.now());

  async function discordRequest(path: string, init: RequestInit): Promise<unknown> {
    if (!config.botToken) {
      throw new Error('Discord botToken is required for REST channel operations');
    }
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bot ${config.botToken}`);
    if (init.body !== undefined && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    const method = init.method ?? 'GET';

    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      const response = await fetchFn(`${DISCORD_API_BASE}${path}`, { ...init, headers });
      if (response.ok) {
        if (response.status === 204) {
          return undefined;
        }
        return response.json();
      }

      const errorDetails = await parseDiscordErrorResponse(response, nowFn());

      if (response.status === 429) {
        if (errorDetails.retryAfterMs > maxRetryAfterMs) {
          throw new DiscordRateLimitError({
            message: `Discord API ${method} ${path} rate limited (429): retryAfterMs (${errorDetails.retryAfterMs}) exceeds maxRetryAfterMs (${maxRetryAfterMs})`,
            status: response.status,
            method,
            path,
            retryAfterMs: errorDetails.retryAfterMs,
            global: errorDetails.global,
            reason: 'retry_after_exceeded',
            code: errorDetails.code,
            discordMessage: errorDetails.discordMessage,
          });
        }
        if (attempt >= maxRetries) {
          throw new DiscordRateLimitError({
            message: `Discord API ${method} ${path} rate limited (429): retries exhausted after ${attempt} retries`,
            status: response.status,
            method,
            path,
            retryAfterMs: errorDetails.retryAfterMs,
            global: errorDetails.global,
            reason: 'retries_exhausted',
            code: errorDetails.code,
            discordMessage: errorDetails.discordMessage,
          });
        }
        await sleepFn(errorDetails.retryAfterMs);
        continue;
      }

      throw new DiscordApiError({
        message: errorDetails.discordMessage
          ? `Discord API ${method} ${path} failed (${response.status}): ${errorDetails.discordMessage}`
          : `Discord API ${method} ${path} failed (${response.status})`,
        status: response.status,
        method,
        path,
        code: errorDetails.code,
        discordMessage: errorDetails.discordMessage,
      });
    }

    throw new DiscordApiError({
      message: `Discord API ${method} ${path} failed after retries`,
      status: 429,
      method,
      path,
    });
  }

  return {
    async createChannel(spec: CreateChannelSpec): Promise<PlatformChannelId> {
      if (spec.kind === 'dm') {
        const result = await discordRequest('/users/@me/channels', {
          method: 'POST',
          body: JSON.stringify({ recipient_id: spec.logicalId }),
        });
        return extractChannelId(result, 'DM');
      }

      const guildId = spec.parentContextId ?? config.guildId;
      if (!guildId) {
        throw new Error('Discord guildId is required to create a guild channel');
      }
      const result = await discordRequest(`/guilds/${guildId}/channels`, {
        method: 'POST',
        body: JSON.stringify({ name: spec.name, type: 0 }),
      });
      return extractChannelId(result, 'guild');
    },

    async addMember(channelId: PlatformChannelId, userId: PlatformUserId): Promise<void> {
      await this.setPermission(channelId, userId, { read: true, write: true });
    },

    async removeMember(channelId: PlatformChannelId, userId: PlatformUserId): Promise<void> {
      await this.removePermission(channelId, userId);
    },

    async setPermission(
      channelId: PlatformChannelId,
      userId: PlatformUserId,
      permissions: ChannelPermissions,
    ): Promise<void> {
      const { allow, deny } = buildPermissionBits(permissions);
      await discordRequest(`/channels/${channelId}/permissions/${userId}`, {
        method: 'PUT',
        body: JSON.stringify({ type: 1, allow, deny }),
      });
    },

    async removePermission(channelId: PlatformChannelId, userId: PlatformUserId): Promise<void> {
      await discordRequest(`/channels/${channelId}/permissions/${userId}`, {
        method: 'DELETE',
      });
    },

    async sendMessage(channelId: PlatformChannelId, payload: RenderedMessage): Promise<void> {
      await discordRequest(`/channels/${channelId}/messages`, {
        method: 'POST',
        body: JSON.stringify({ content: payload.content }),
      });
    },
  };
}
