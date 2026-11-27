import { describe, expect, it } from 'vitest';
import { createLobby, type GameInfo } from '../index.js';
import { runScenario } from './scenario.js';

interface LobbyAction {
  readonly type: 'noop';
}

describe('engine regression scenario harness', () => {
  it('replays deterministic steps against engine state', () => {
    const finalState = runScenario<GameInfo, LobbyAction>({
      name: 'lobby creation baseline',
      initialState: () => createLobby('game-1'),
      reduce: (state, _action) => state,
      steps: [
        {
          name: 'remains in lobby phase',
          action: { type: 'noop' },
          assert: (state) => {
            expect(state).toEqual({ id: 'game-1', phase: 'lobby' });
          },
        },
      ],
    });

    expect(finalState.phase).toBe('lobby');
  });
});
