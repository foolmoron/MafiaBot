import type { RoleComponent } from '../components/types.js';
import type { RoleId, RoleDefinition } from '../core/types.js';

export const vanillaComponent: RoleComponent = () => ({
  id: 'vanilla',
  name: 'Vanilla',
  description: 'You have no special abilities. Use your voice and your vote.',
});

export const vanillaRole: RoleDefinition = {
  id: 'vanilla' as RoleId,
  components: [vanillaComponent],
};
