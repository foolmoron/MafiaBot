import type { RoleDefinition, RoleId } from '../core/types.js';
import { ammoComponent } from '../components/ammo.js';
import { singleTargetComponent } from '../components/target.js';

export const poisonerRole: RoleDefinition = {
  id: 'poisoner' as RoleId,
  components: [
    singleTargetComponent({
      actionType: 'poisoner.poison',
      actionCommand: 'poison',
      actionVerb: 'poison a target (kills them 1 night later)',
    }),
    ammoComponent(1, 'You are out of poison for the rest of the game.'),
    (base) => ({
      id: 'poisoner',
      name: 'Poisoner',
      description: 'Poison a player at night; they die one night later.',
      onNightAction: (ctx) => {
        base.onNightAction(ctx);
        const action = ctx.nightActions.find(
          (a) => a.actorId === ctx.player.id && a.actionType === 'poisoner.poison',
        );
        const targetId = action?.targetIds[0];
        if (!targetId) {
          return;
        }
        const ammo = ctx.getPlayerState('ammo');
        if (typeof ammo === 'number') {
          ctx.setPlayerState('ammo', ammo - 1);
        }
        ctx.addKill({
          targetId,
          sourceId: ctx.player.id,
          kind: 'kill',
          delayDays: 1,
          reason: `Poisoned N${ctx.state.day}`,
        });
      },
    }),
  ],
};
