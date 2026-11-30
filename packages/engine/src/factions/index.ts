import type { FactionDefinition } from '../core/types';
import { independentFaction } from './independent';
import { mafiaFaction } from './mafia';
import { townFaction } from './town';

export { independentFaction, mafiaFaction, townFaction };

export const defaultFactions: Readonly<Record<string, FactionDefinition>> = {
  town: townFaction,
  mafia: mafiaFaction,
  independent: independentFaction,
};
