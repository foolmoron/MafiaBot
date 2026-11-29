import type {
  ChannelView,
  ChatMessageView,
  PublicGameView,
  SelfPlayerView,
} from '@mafiabot/platform-core';
import { describe, expect, it } from 'vitest';
import {
  applyServerMessage,
  computeVoteCounts,
  createInitialRoomState,
  selectChannel,
} from './room-store.js';

const selfView: SelfPlayerView = {
  id: 'p_1',
  name: 'Alice',
  inGame: true,
  alive: true,
  confirmed: true,
  modIds: [],
};

const gameView: PublicGameView = {
  id: 'room-1',
  phase: 'day',
  day: 1,
  players: [
    { id: 'p_1', name: 'Alice', alive: true, confirmed: true, online: true },
    { id: 'p_2', name: 'Bob', alive: true, confirmed: true, online: true },
  ],
  votes: [
    { voterId: 'p_1', targetId: 'p_2', timestampMs: 100 },
    { voterId: 'p_2', targetId: 'p_2', timestampMs: 101 },
  ],
};

const channels: readonly ChannelView[] = [
  { id: 'main', kind: 'main', name: 'Town', canWrite: true },
  { id: 'dm:p_1', kind: 'dm', name: 'MafiaBot', canWrite: true },
];

const makeMsg = (id: string, channelId: string, text: string): ChatMessageView => ({
  id,
  channelId,
  senderId: 'p_2',
  senderName: 'Bob',
  senderKind: 'player',
  text,
  timestampMs: 1000,
});

describe('room-store', () => {
  it('hydrates room snapshot and resets unread counts', () => {
    let state = createInitialRoomState();
    state = applyServerMessage(state, {
      type: 'room.snapshot',
      roomId: 'ABCD',
      self: selfView,
      game: gameView,
      channels,
      messages: { main: [makeMsg('m1', 'main', 'hi')] },
    });

    expect(state.self?.id).toBe('p_1');
    expect(state.activeChannelId).toBe('main');
    expect(state.messagesByChannel['main']).toHaveLength(1);
    expect(state.unreadByChannel).toEqual({});
  });

  it('deduplicates messages and tracks unreads only for non-active channels', () => {
    let state = createInitialRoomState();
    state = applyServerMessage(state, {
      type: 'room.snapshot',
      roomId: 'ABCD',
      self: selfView,
      game: gameView,
      channels,
      messages: {},
    });

    // Active channel message does not increment unread
    state = applyServerMessage(state, {
      type: 'chat.message',
      message: makeMsg('m1', 'main', 'a'),
    });
    expect(state.unreadByChannel['main']).toBeUndefined();

    // Duplicate message ID is ignored
    state = applyServerMessage(state, {
      type: 'chat.message',
      message: makeMsg('m1', 'main', 'a'),
    });
    expect(state.messagesByChannel['main']).toHaveLength(1);

    // Background DM channel increments unread and clears when selected
    state = applyServerMessage(state, {
      type: 'chat.message',
      message: makeMsg('m2', 'dm:p_1', 'Your Role'),
    });
    expect(state.unreadByChannel['dm:p_1']).toBe(1);

    state = selectChannel(state, 'dm:p_1');
    expect(state.activeChannelId).toBe('dm:p_1');
    expect(state.unreadByChannel['dm:p_1']).toBeUndefined();
  });

  it('falls back to first channel if the active channel disappears on room.state', () => {
    let state = createInitialRoomState();
    state = selectChannel(state, 'group:mafia');
    state = applyServerMessage(state, {
      type: 'room.state',
      self: selfView,
      game: gameView,
      channels,
    });
    expect(state.activeChannelId).toBe('main');
  });

  it('aggregates public vote counts per target', () => {
    const counts = computeVoteCounts(gameView);
    expect(counts.get('p_2')).toBe(2);
    expect(counts.get('p_1')).toBeUndefined();
  });
});
