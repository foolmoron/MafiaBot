import type { RoleId, RoleDefinition } from '../core/types.js';
import { ammoComponent } from '../components/ammo.js';
import { singleTargetComponent } from '../components/target.js';

export const vigilanteRole: RoleDefinition = {
  id: 'vigilante' as RoleId,
  components: [
    singleTargetComponent({
      actionType: 'vigilante.kill',
      actionCommand: 'kill',
      actionVerb: 'shoot a target',
    }),
    ammoComponent(1, 'You are out of bullets for the rest of the game.'),
    (base) => ({
      id: 'vigilante',
      name: 'Vigilante',
      description: 'Shoot a player during the night (limited ammo).',
      hasGun: true,
      onNightAction: (ctx) => {
        base.onNightAction(ctx);
        const action = ctx.nightActions.find(
          (a) => a.actorId === ctx.player.id && a.actionType === 'vigilante.kill',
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
          bulletproofable: true,
          reason: `Shot N${ctx.state.day}`,
        });
      },
    }),
  ],
};
