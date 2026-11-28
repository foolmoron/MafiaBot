import type { RoleDefinition, RoleId } from '../core/types.js';
import { copComponents } from './cop.js';

export const insaneCopRole: RoleDefinition = {
  id: 'insane-cop' as RoleId,
  components: [
    ...copComponents,
    () => ({
      id: 'insane-cop',
      trueName: 'Insane Cop',
      innocenceModifier: (innocent: boolean) => !innocent,
    }),
  ],
};
