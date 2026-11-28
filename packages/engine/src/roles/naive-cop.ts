import type { RoleDefinition, RoleId } from '../core/types.js';
import { copComponents } from './cop.js';

export const naiveCopRole: RoleDefinition = {
  id: 'naive-cop' as RoleId,
  components: [
    ...copComponents,
    () => ({
      id: 'naive-cop',
      trueName: 'Naive Cop',
      innocenceModifier: () => true,
    }),
  ],
};
