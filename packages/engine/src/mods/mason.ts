import type { RoleComponent } from '../components/types.js';
import type { ModId, ModDefinition } from '../core/types.js';

export const masonComponent: RoleComponent = () => ({
  sharedChannel: 'mason',
});

export const masonMod: ModDefinition = {
  id: 'mason' as ModId,
  name: 'Mason',
  description: 'You share a private chat channel with all other Masons.',
  component: masonComponent,
};
