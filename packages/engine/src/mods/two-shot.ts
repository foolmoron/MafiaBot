import type { RoleComponent } from '../components/types';
import type { ModId, ModDefinition } from '../core/types';

export const twoShotComponent: RoleComponent = () => ({
  ammo: 2,
});

export const twoShotMod: ModDefinition = {
  id: 'two-shot' as ModId,
  name: '2-Shot',
  description: 'You can fire your ability twice in a game instead of once.',
  component: twoShotComponent,
};
