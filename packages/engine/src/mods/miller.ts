import type { RoleComponent } from '../components/types.js';
import type { ModDefinition, ModId } from '../core/types.js';

export const millerComponent: RoleComponent = () => ({
  forceInnocent: false,
});

export const millerMod: ModDefinition = {
  id: 'miller' as ModId,
  name: 'Miller',
  description: 'You scan as scum to cops, regardless of faction.',
  component: millerComponent,
};
