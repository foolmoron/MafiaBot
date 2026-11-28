import type { RoleId, RoleDefinition } from '../core/types.js';
import { singleTargetComponent } from '../components/target.js';

export const bodyguardRole: RoleDefinition = {
  id: 'bodyguard' as RoleId,
  components: [
    singleTargetComponent({
      actionType: 'bodyguard.guard',
      actionCommand: 'guard',
      actionVerb: 'guard a target in exchange for your life',
      canSelfTarget: false,
    }),
    (base) => ({
      id: 'bodyguard',
      name: 'Bodyguard',
      description: 'Guard a player each night, dying in their place if they are attacked.',
      onNightPostAction: (ctx) => {
        base.onNightPostAction(ctx);
        const action = ctx.nightActions.find(
          (a) => a.actorId === ctx.player.id && a.actionType === 'bodyguard.guard',
        );
        const targetId = action?.targetIds[0];
        if (!targetId) {
          return;
        }
        ctx.addProtect({
          targetId,
          sourceId: ctx.player.id,
          kind: 'guard',
        });
      },
    }),
  ],
};
