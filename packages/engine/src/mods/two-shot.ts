import type { RoleComponent } from '../components/types.js';
import type { ModDefinition, ModId } from '../core/types.js';

export const twoShotComponent: RoleComponent = () => ({
  ammo: 2,
});

export const twoShotMod: ModDefinition = {
  id: 'two-shot' as ModId,
  name: '2-Shot',
  description: 'You can fire your ability twice in a game instead of once.',
  component: twoShotComponent,
};
