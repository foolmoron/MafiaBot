import { doubleTargetComponent } from '../components/target.js';
import type { RoleDefinition, RoleId } from '../core/types.js';

export const busDriverRole: RoleDefinition = {
  id: 'bus-driver' as RoleId,
  components: [
    doubleTargetComponent({
      actionType: 'bus-driver.bus',
      actionCommand: 'bus',
      actionVerb: 'swap all night actions targeting one player with another',
      canSelfTarget: false,
      actionTags: ['redirect'],
    }),
    (base) => ({
      id: 'bus-driver',
      name: 'Bus Driver',
      description: 'Swap all night actions targeting two players each night.',
      onNightRedirect: (ctx) => {
        base.onNightRedirect(ctx);
        const action = ctx.nightActions.find(
          (a) => a.actorId === ctx.player.id && a.actionType === 'bus-driver.bus',
        );
        const t1 = action?.targetIds[0];
        const t2 = action?.targetIds[1];
        if (!t1 || !t2) {
          return;
        }
        for (let i = 0; i < ctx.nightActions.length; i += 1) {
          const na = ctx.nightActions[i];
          if (!na || na.actorId === ctx.player.id) {
            continue;
          }
          const swapped = na.targetIds.map((tid) => (tid === t1 ? t2 : tid === t2 ? t1 : tid));
          ctx.nightActions[i] = { ...na, targetIds: swapped };
        }
      },
    }),
  ],
};
