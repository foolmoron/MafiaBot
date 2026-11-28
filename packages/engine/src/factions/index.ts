import type { FactionDefinition } from '../core/types.js';
import { independentFaction } from './independent.js';
import { mafiaFaction } from './mafia.js';
import { townFaction } from './town.js';

export { independentFaction, mafiaFaction, townFaction };

export const defaultFactions: Readonly<Record<string, FactionDefinition>> = {
  town: townFaction,
  mafia: mafiaFaction,
  independent: independentFaction,
};
