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

export interface DiscordRestConfig {
  readonly botToken?: string;
  readonly guildId?: string;
  readonly fetchImpl?: typeof fetch;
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

  async function discordRequest(path: string, init: RequestInit): Promise<unknown> {
    if (!config.botToken) {
      throw new Error('Discord botToken is required for REST channel operations');
    }
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bot ${config.botToken}`);
    if (init.body !== undefined && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    const response = await fetchFn(`${DISCORD_API_BASE}${path}`, { ...init, headers });
    if (!response.ok) {
      throw new Error(`Discord API ${init.method ?? 'GET'} ${path} failed (${response.status})`);
    }
    if (response.status === 204) {
      return undefined;
    }
    return response.json();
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
