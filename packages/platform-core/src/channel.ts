import { z } from 'zod';
import type { RenderedMessage } from './renderer.js';
import type { PlatformChannelId, PlatformUserId } from './types.js';

export const CHANNEL_KINDS = ['main', 'group', 'dm'] as const;
export const channelKindSchema = z.enum(CHANNEL_KINDS);
export type ChannelKind = z.infer<typeof channelKindSchema>;

export const channelPermissionsSchema = z.object({
  read: z.boolean().optional(),
  write: z.boolean().optional(),
});

export interface ChannelPermissions {
  readonly read?: boolean | undefined;
  readonly write?: boolean | undefined;
}

export interface CreateChannelSpec {
  readonly logicalId: string;
  readonly kind: ChannelKind;
  readonly name: string;
  readonly parentContextId?: string;
}

export interface ChannelService {
  createChannel(spec: CreateChannelSpec): Promise<PlatformChannelId>;
  addMember(channelId: PlatformChannelId, userId: PlatformUserId): Promise<void>;
  removeMember(channelId: PlatformChannelId, userId: PlatformUserId): Promise<void>;
  setPermission(
    channelId: PlatformChannelId,
    userId: PlatformUserId,
    permissions: ChannelPermissions,
  ): Promise<void>;
  removePermission(channelId: PlatformChannelId, userId: PlatformUserId): Promise<void>;
  sendMessage(channelId: PlatformChannelId, payload: RenderedMessage): Promise<void>;
}
