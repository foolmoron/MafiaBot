export * from './components/index';
export * from './core/blocks';
export * from './core/effects';
export * from './core/reducer';
export * from './core/schema';
export * from './core/types';
export * from './factions/index';
export * from './mods/index';
export * from './roles/index';

import type { GameRegistry } from './core/types';
import { defaultFactions } from './factions/index';
import { defaultMods } from './mods/index';
import { defaultRoles } from './roles/index';

export const defaultRegistry: GameRegistry = {
  factions: defaultFactions,
  roles: defaultRoles,
  mods: defaultMods,
};
