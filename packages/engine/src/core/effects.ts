import type { MessageBlock } from './blocks.js';
import type { ChannelId, FactionId, Phase, PlayerId } from './types.js';

export type ChannelKind = 'main' | 'group' | 'dm';

export type GameEffect =
  | {
      readonly type: 'channel.create';
      readonly channelId: ChannelId;
      readonly kind: ChannelKind;
      readonly name: string;
    }
  | {
      readonly type: 'channel.addMember';
      readonly channelId: ChannelId;
      readonly playerId: PlayerId;
    }
  | {
      readonly type: 'channel.removeMember';
      readonly channelId: ChannelId;
      readonly playerId: PlayerId;
    }
  | {
      readonly type: 'channel.setPermission';
      readonly channelId: ChannelId;
      readonly playerId: PlayerId;
      readonly read?: boolean;
      readonly write?: boolean;
    }
  | {
      readonly type: 'channel.removePermission';
      readonly channelId: ChannelId;
      readonly playerId: PlayerId;
    }
  | {
      readonly type: 'message.send';
      readonly channelId: ChannelId;
      readonly blocks: readonly MessageBlock[];
    }
  | {
      readonly type: 'timer.set';
      readonly phase: Phase;
      readonly durationMs: number;
    }
  | {
      readonly type: 'game.ended';
      readonly winners: readonly PlayerId[];
      readonly winningFactionIds: readonly FactionId[];
    };
