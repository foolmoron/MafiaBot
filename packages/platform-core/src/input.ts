import type { PlatformChannelId, PlatformId, PlatformUserId } from './types.js';

interface InputEventBase {
  readonly platform: PlatformId;
  readonly channelId: PlatformChannelId;
  readonly userId: PlatformUserId;
  readonly userName: string;
  readonly timestampMs: number;
}

export type InputEvent =
  | (InputEventBase & { readonly type: 'game.create' })
  | (InputEventBase & { readonly type: 'player.join' })
  | (InputEventBase & { readonly type: 'player.leave' })
  | (InputEventBase & { readonly type: 'game.start' })
  | (InputEventBase & { readonly type: 'player.confirm' })
  | (InputEventBase & { readonly type: 'vote.cast'; readonly targetId: PlatformUserId })
  | (InputEventBase & { readonly type: 'vote.remove' })
  | (InputEventBase & { readonly type: 'vote.noLynch' })
  | (InputEventBase & {
      readonly type: 'night.action';
      readonly targetIds: readonly PlatformUserId[];
    })
  | (InputEventBase & { readonly type: 'night.cancel' })
  | (InputEventBase & { readonly type: 'night.none' })
  | (InputEventBase & { readonly type: 'info.votes' })
  | (InputEventBase & { readonly type: 'info.players' })
  | (InputEventBase & { readonly type: 'info.role' });

export interface InputDispatchResult {
  readonly reply?: string;
  readonly ephemeral?: boolean;
}

export type InputDispatcher = (event: InputEvent) => Promise<InputDispatchResult | void>;
