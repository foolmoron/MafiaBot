import type { RenderedMessage } from './renderer.js';
import type { PlatformChannelId, PlatformUserId } from './types.js';

export type ChannelKind = 'main' | 'group' | 'dm';

export interface ChannelPermissions {
  readonly read?: boolean;
  readonly post?: boolean;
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
