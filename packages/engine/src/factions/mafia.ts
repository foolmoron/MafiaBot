import type { FactionId, FactionDefinition } from '../core/types.js';

export const mafiaFaction: FactionDefinition = {
  id: 'mafia' as FactionId,
  name: 'Mafia',
  description:
    'You win when your team controls half or more of the remaining players and all other scum teams are dead. You share a private chat with your fellow Mafia.',
  sharedChannel: true,
  isVictory: (state) => {
    const alive = state.players.filter((p) => p.alive);
    if (alive.length === 0) {
      return false;
    }
    const hasThirdParty = alive.some(
      (p) => p.factionId !== ('mafia' as FactionId) && p.factionId !== ('town' as FactionId),
    );
    if (hasThirdParty) {
      return false;
    }
    const mafiaCount = alive.filter((p) => p.factionId === ('mafia' as FactionId)).length;
    return mafiaCount >= alive.length / 2;
  },
};
