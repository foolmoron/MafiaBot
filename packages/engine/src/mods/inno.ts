import type { RoleComponent } from '../components/types.js';
import type { ModDefinition, ModId } from '../core/types.js';

export const innoComponent: RoleComponent = () => ({
  forceInnocent: true,
});

export const innoMod: ModDefinition = {
  id: 'inno' as ModId,
  name: 'Innocent-scanning',
  description: 'You scan as innocent to cops, regardless of faction.',
  component: innoComponent,
};
