import type { RoleDefinition, RoleId } from '../core/types.js';
import { copComponents } from './cop.js';

export const paranoidCopRole: RoleDefinition = {
  id: 'paranoid-cop' as RoleId,
  components: [
    ...copComponents,
    () => ({
      id: 'paranoid-cop',
      trueName: 'Paranoid Cop',
      innocenceModifier: () => false,
    }),
  ],
};
