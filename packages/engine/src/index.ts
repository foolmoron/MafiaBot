export * from './components/index.js';
export * from './core/blocks.js';
export * from './core/effects.js';
export * from './core/reducer.js';
export * from './core/schema.js';
export * from './core/types.js';
export * from './factions/index.js';
export * from './mods/index.js';
export * from './roles/index.js';

import type { GameRegistry } from './core/types.js';
import { defaultFactions } from './factions/index.js';
import { defaultMods } from './mods/index.js';
import { defaultRoles } from './roles/index.js';

export const defaultRegistry: GameRegistry = {
  factions: defaultFactions,
  roles: defaultRoles,
  mods: defaultMods,
};
