import type { RoleDefinition, RoleId } from '../core/types.js';
import { singleTargetComponent } from '../components/target.js';

export const doctorRole: RoleDefinition = {
  id: 'doctor' as RoleId,
  components: [
    singleTargetComponent({
      actionType: 'doctor.protect',
      actionCommand: 'protect',
      actionVerb: 'protect a target from dying tonight',
      canSelfTarget: false,
    }),
    (base) => ({
      id: 'doctor',
      name: 'Doctor',
      description: 'Protect a player from dying each night.',
      onNightAction: (ctx) => {
        base.onNightAction(ctx);
        const action = ctx.nightActions.find(
          (a) => a.actorId === ctx.player.id && a.actionType === 'doctor.protect',
        );
        const targetId = action?.targetIds[0];
        if (!targetId) {
          return;
        }
        ctx.addProtect({
          targetId,
          sourceId: ctx.player.id,
          kind: 'protect',
        });
      },
    }),
  ],
};
