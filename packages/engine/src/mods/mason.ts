import type { RoleComponent } from '../components/types';
import type { ModId, ModDefinition } from '../core/types';

export const masonComponent: RoleComponent = () => ({
  sharedChannel: 'mason',
});

export const masonMod: ModDefinition = {
  id: 'mason' as ModId,
  name: 'Mason',
  description: 'You share a private chat channel with all other Masons.',
  component: masonComponent,
};
