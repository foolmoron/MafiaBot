import type { RoleDefinition, RoleId } from '../core/types.js';
import { singleTargetComponent } from '../components/target.js';
import { roleblockerCoreComponent } from './roleblocker.js';

export const prostituteRole: RoleDefinition = {
  id: 'prostitute' as RoleId,
  components: [
    singleTargetComponent({
      actionType: 'prostitute.block',
      actionCommand: 'block',
      actionVerb: 'block a target from performing their role',
    }),
    roleblockerCoreComponent('prostitute', 'Prostitute'),
  ],
};
