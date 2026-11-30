import type { RoleComponent } from '../components/types';
import type { ModId, ModDefinition } from '../core/types';

export const millerComponent: RoleComponent = () => ({
  forceInnocent: false,
});

export const millerMod: ModDefinition = {
  id: 'miller' as ModId,
  name: 'Miller',
  description: 'You scan as scum to cops, regardless of faction.',
  component: millerComponent,
};
