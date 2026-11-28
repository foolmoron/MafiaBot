import type { FactionId, FactionDefinition } from '../core/types.js';

export const townFaction: FactionDefinition = {
  id: 'town' as FactionId,
  name: 'Town',
  description:
    'You win when all scum (Mafia, Serial Killers, etc.) are dead. You do not know who your fellow townies are.',
  isVictory: (state) => {
    const alive = state.players.filter((p) => p.alive);
    return alive.length > 0 && alive.every((p) => p.factionId === ('town' as FactionId));
  },
};
