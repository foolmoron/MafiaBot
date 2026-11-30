import type { RoleId, RoleDefinition } from '../core/types';
import { singleTargetComponent } from '../components/target';
import { roleblockerCoreComponent } from './roleblocker';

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
