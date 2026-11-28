import type { RoleId, RoleDefinition } from '../core/types.js';
import { innoComponent } from '../mods/inno.js';
import { vanillaComponent } from './vanilla.js';

export const godfatherRole: RoleDefinition = {
  id: 'godfather' as RoleId,
  components: [
    vanillaComponent,
    innoComponent,
    () => ({
      id: 'godfather',
      name: 'Godfather',
      description: 'You have no active abilities, but you scan as innocent to cops.',
    }),
  ],
};
