import type {
  ChannelView,
  ChatMessageView,
  FeedbackReceipt,
  PublicGameView,
  SelfPlayerView,
  ServerMessage,
} from '@mafiabot/platform-core';

export type ConnectionStatus = 'connecting' | 'connected' | 'disconnected';

export interface RoomState {
  readonly status: ConnectionStatus;
  readonly self: SelfPlayerView | null;
  readonly game: PublicGameView | null;
  readonly channels: readonly ChannelView[];
  readonly activeChannelId: string;
  readonly messagesByChannel: Readonly<Record<string, readonly ChatMessageView[]>>;
  readonly unreadByChannel: Readonly<Record<string, number>>;
  readonly lastError: string | null;
  readonly lastFeedbackReceipt: FeedbackReceipt | null;
}

export function createInitialRoomState(): RoomState {
  return {
    status: 'disconnected',
    self: null,
    game: null,
    channels: [],
    activeChannelId: 'main',
    messagesByChannel: {},
    unreadByChannel: {},
    lastError: null,
    lastFeedbackReceipt: null,
  };
}

function resolveActiveChannelId(current: string, channels: readonly ChannelView[]): string {
  if (channels.length === 0) {
    return current;
  }
  if (channels.some((ch) => ch.id === current)) {
    return current;
  }
  return channels[0]?.id ?? current;
}

export function applyServerMessage(state: RoomState, message: ServerMessage): RoomState {
  switch (message.type) {
    case 'room.snapshot': {
      const nextActive = resolveActiveChannelId(state.activeChannelId, message.channels);
      return {
        ...state,
        self: message.self,
        game: message.game,
        channels: message.channels,
        activeChannelId: nextActive,
        messagesByChannel: message.messages,
        unreadByChannel: {},
      };
    }
    case 'room.state': {
      const nextActive = resolveActiveChannelId(state.activeChannelId, message.channels);
      return {
        ...state,
        self: message.self,
        game: message.game,
        channels: message.channels,
        activeChannelId: nextActive,
      };
    }
    case 'chat.message': {
      const msg = message.message;
      const existing = state.messagesByChannel[msg.channelId] ?? [];
      if (existing.some((item) => item.id === msg.id)) {
        return state;
      }

      const nextMessagesByChannel: Record<string, readonly ChatMessageView[]> = {
        ...state.messagesByChannel,
        [msg.channelId]: [...existing, msg],
      };

      const nextUnreadByChannel =
        msg.channelId === state.activeChannelId
          ? state.unreadByChannel
          : {
              ...state.unreadByChannel,
              [msg.channelId]: (state.unreadByChannel[msg.channelId] ?? 0) + 1,
            };

      return {
        ...state,
        messagesByChannel: nextMessagesByChannel,
        unreadByChannel: nextUnreadByChannel,
      };
    }
    case 'feedback.ack':
      return {
        ...state,
        lastFeedbackReceipt: message.receipt,
      };
    case 'error': {
      const errorText =
        message.code === 'RATE_LIMITED' && message.retryAfterMs !== undefined
          ? `${message.message} (retry in ${String(Math.max(1, Math.ceil(message.retryAfterMs / 1000)))}s)`
          : message.message;
      return {
        ...state,
        lastError: errorText,
      };
    }
    case 'pong':
      return state;
  }
}

export function selectChannel(state: RoomState, channelId: string): RoomState {
  if (state.activeChannelId === channelId && !state.unreadByChannel[channelId]) {
    return state;
  }
  const nextUnread = { ...state.unreadByChannel };
  delete nextUnread[channelId];
  return {
    ...state,
    activeChannelId: channelId,
    unreadByChannel: nextUnread,
  };
}

export function setConnectionStatus(state: RoomState, status: ConnectionStatus): RoomState {
  return state.status === status ? state : { ...state, status };
}

export function setRoomError(state: RoomState, lastError: string | null): RoomState {
  return state.lastError === lastError ? state : { ...state, lastError };
}

export function computeVoteCounts(game: PublicGameView | null): ReadonlyMap<string, number> {
  const counts = new Map<string, number>();
  if (!game) {
    return counts;
  }
  for (const vote of game.votes) {
    counts.set(vote.targetId, (counts.get(vote.targetId) ?? 0) + 1);
  }
  return counts;
}
