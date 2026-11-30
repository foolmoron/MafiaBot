import type { RoleId, RoleDefinition } from '../core/types';
import { innoComponent } from '../mods/inno';
import { vanillaComponent } from './vanilla';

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
