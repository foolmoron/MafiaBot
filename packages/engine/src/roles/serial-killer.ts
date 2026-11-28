import { singleTargetComponent } from '../components/target.js';
import type { RoleDefinition, RoleId } from '../core/types.js';
import { millerComponent } from '../mods/miller.js';

export const serialKillerRole: RoleDefinition = {
  id: 'serial-killer' as RoleId,
  components: [
    singleTargetComponent({
      actionType: 'serial-killer.kill',
      actionCommand: 'kill',
      actionVerb: 'kill a target',
      mustDoAction: true,
    }),
    millerComponent,
    (base) => ({
      id: 'serial-killer',
      name: 'Serial Killer',
      description: 'You must kill someone every night. You scan as scum to cops.',
      onNightAction: (ctx) => {
        base.onNightAction(ctx);
        const action = ctx.nightActions.find(
          (a) => a.actorId === ctx.player.id && a.actionType === 'serial-killer.kill',
        );
        const targetId = action?.targetIds[0];
        if (!targetId) {
          return;
        }
        ctx.addKill({
          targetId,
          sourceId: ctx.player.id,
          kind: 'kill',
          reason: `Killed by Serial Killer N${ctx.state.day}`,
        });
      },
    }),
  ],
};
