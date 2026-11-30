import { describe, expect, it } from 'vitest';
import {
  createGameRoom,
  defaultRegistry,
  gameStateSchema,
  reduce,
  replayFromState,
  replayGame,
  type EngineEvent,
  type FactionId,
  type GameState,
  type PlayerId,
  type RoleId,
} from './index.js';

function applyEvents(initial: GameState, events: readonly EngineEvent[]): GameState {
  let state = initial;
  for (const event of events) {
    state = reduce(state, event, defaultRegistry).state;
  }
  return state;
}

describe('game state input recording, version, and seeded replay', () => {
  it('stores version, seed, and rngState on createGameRoom and rejects blank version', () => {
    const room = createGameRoom('room-1', 'abc1234', 42);
    expect(room.version).toBe('abc1234');
    expect(room.rngSeed).toBe(42);
    expect(room.rngState).toBe(42);
    expect(room.inputs).toEqual([]);

    expect(() => createGameRoom('room-1', '   ')).toThrow(
      'Game version must be a non-empty string',
    );
  });

  it('records all timestamped inputs directly as EngineEvents and replays deterministically', () => {
    const events: EngineEvent[] = [
      { type: 'player.join', playerId: 'p1' as PlayerId, name: 'Alice', timestampMs: 1000 },
      { type: 'player.join', playerId: 'p2' as PlayerId, name: 'Bob', timestampMs: 2000 },
      { type: 'player.join', playerId: 'p3' as PlayerId, name: 'Charlie', timestampMs: 3000 },
      {
        type: 'game.start',
        assignments: [
          {
            playerId: 'p1' as PlayerId,
            factionId: 'mafia' as FactionId,
            roleId: 'vanilla' as RoleId,
          },
          {
            playerId: 'p2' as PlayerId,
            factionId: 'town' as FactionId,
            roleId: 'vanilla' as RoleId,
          },
          {
            playerId: 'p3' as PlayerId,
            factionId: 'town' as FactionId,
            roleId: 'vanilla' as RoleId,
          },
        ],
        requireConfirm: false,
        timestampMs: 4000,
      },
      {
        type: 'vote.cast',
        voterId: 'p2' as PlayerId,
        targetId: 'p1' as PlayerId,
        timestampMs: 5000,
      },
      {
        type: 'vote.cast',
        voterId: 'p3' as PlayerId,
        targetId: 'p1' as PlayerId,
        timestampMs: 6000,
      },
    ];

    const live = applyEvents(createGameRoom('room-replay', 'sha-999', 1337), events);
    expect(live.inputs).toEqual(events);
    expect(live.phase).toBe('game-over');

    // Serialize & parse through gameStateSchema (simulating local replay from persisted JSON)
    const parsed = gameStateSchema.parse(JSON.parse(JSON.stringify(live)));
    const replayed = replayFromState(parsed, defaultRegistry);
    expect(replayed).toEqual(live);
  });

  it('replays RNG-using night actions deterministically from the stored seed', () => {
    const events: EngineEvent[] = [
      { type: 'player.join', playerId: 'p1' as PlayerId, name: 'Alice', timestampMs: 100 },
      { type: 'player.join', playerId: 'p2' as PlayerId, name: 'Bob', timestampMs: 200 },
      { type: 'player.join', playerId: 'p3' as PlayerId, name: 'Charlie', timestampMs: 300 },
      {
        type: 'game.start',
        assignments: [
          {
            playerId: 'p1' as PlayerId,
            factionId: 'mafia' as FactionId,
            roleId: 'vanilla' as RoleId,
          },
          { playerId: 'p2' as PlayerId, factionId: 'town' as FactionId, roleId: 'cop' as RoleId },
          {
            playerId: 'p3' as PlayerId,
            factionId: 'town' as FactionId,
            roleId: 'vanilla' as RoleId,
          },
        ],
        requireConfirm: false,
        timestampMs: 400,
      },
      { type: 'phase.timeout', timestampMs: 500 },
      // Night timeout forces random night actions using the seeded PRNG
      { type: 'phase.timeout', timestampMs: 600 },
    ];

    const live = applyEvents(createGameRoom('room-rng', 'sha-rng', 987654321), events);
    expect(live.rngSeed).toBe(987654321);

    const replayed = replayFromState(live, defaultRegistry);
    expect(replayed).toEqual(live);

    const replayedViaInputs = replayGame(live.inputs, {
      roomId: live.id,
      version: live.version,
      rngSeed: live.rngSeed,
      registry: defaultRegistry,
    });
    expect(replayedViaInputs).toEqual(live);
  });

  it('rejects invalid recorded input during replayGame', () => {
    expect(() =>
      replayGame([{ type: 'not.a.real.event' } as unknown as EngineEvent], {
        roomId: 'room-bad',
        version: 'dev',
        rngSeed: 0,
        registry: defaultRegistry,
      }),
    ).toThrow('Invalid recorded input at index 0');
  });
});
