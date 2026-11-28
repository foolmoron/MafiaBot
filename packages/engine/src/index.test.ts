import { describe, expect, it } from 'vitest';
import { createGameRoom } from './index.js';

describe('createGameRoom', () => {
  it('initializes a game in the lobby phase', () => {
    expect(createGameRoom('game-1')).toEqual({
      id: 'game-1',
      phase: 'lobby',
      day: 0,
      players: [],
      votes: [],
      voteHistory: [],
      nightActions: [],
      pendingKills: [],
    });
  });
});
