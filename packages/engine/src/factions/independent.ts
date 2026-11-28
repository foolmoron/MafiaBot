import type { FactionId, FactionDefinition } from '../core/types.js';

export const independentFaction: FactionDefinition = {
  id: 'independent' as FactionId,
  name: 'Independent',
  description: 'You win only when you are the last player standing.',
  isVictory: (state, player) => {
    const alive = state.players.filter((p) => p.alive);
    return alive.length === 1 && alive[0]?.id === player.id;
  },
};
