import { describe, expect, it } from 'vitest';
import {
  buildDefaultAssignments,
  createGameRoom,
  defaultRegistry,
  type FactionId,
  type PlayerId,
  type PlayerState,
  type RoleId,
} from './index.js';

describe('createGameRoom', () => {
  it('initializes a game in the lobby phase with default version and empty inputs', () => {
    expect(createGameRoom('game-1')).toEqual({
      id: 'game-1',
      version: 'dev',
      rngSeed: 0,
      rngState: 0,
      phase: 'lobby',
      day: 0,
      players: [],
      votes: [],
      voteHistory: [],
      nightActions: [],
      pendingKills: [],
      inputs: [],
    });
  });

  it('stores an explicit version and rejects blank versions', () => {
    const room = createGameRoom('game-2', 'abc1234');
    expect(room.version).toBe('abc1234');
    expect(room.inputs).toEqual([]);

    expect(() => createGameRoom('game-3', '')).toThrow('Game version must be a non-empty string');
    expect(() => createGameRoom('game-4', '   \t\n  ')).toThrow(
      'Game version must be a non-empty string',
    );
  });
});

describe('buildDefaultAssignments', () => {
  it('assigns only valid roles and factions from defaultRegistry', () => {
    const players: PlayerState[] = Array.from({ length: 6 }, (_, i) => ({
      id: `p${i + 1}` as PlayerId,
      name: `Player ${i + 1}`,
      alive: true,
      factionId: 'town' as FactionId,
      roleId: 'vanilla' as RoleId,
      modIds: [],
      confirmed: false,
      state: {},
    }));

    const assignments = buildDefaultAssignments(players, { nextRandomInt: () => 0 });
    expect(assignments).toHaveLength(6);

    for (const assignment of assignments) {
      expect(defaultRegistry.roles[assignment.roleId]).toBeDefined();
      expect(defaultRegistry.factions[assignment.factionId]).toBeDefined();
    }

    const mafia = assignments.filter((a) => a.factionId === ('mafia' as FactionId));
    expect(mafia).toHaveLength(2);
    expect(mafia.some((a) => a.roleId === ('godfather' as RoleId))).toBe(true);
    expect(assignments.some((a) => a.roleId === ('doctor' as RoleId))).toBe(true);
    expect(assignments.some((a) => a.roleId === ('cop' as RoleId))).toBe(true);
  });
});
