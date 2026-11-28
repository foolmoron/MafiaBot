import type { RoleId, RoleDefinition } from '../core/types.js';
import { ammoComponent } from '../components/ammo.js';
import { singleTargetComponent } from '../components/target.js';

export const assassinRole: RoleDefinition = {
  id: 'assassin' as RoleId,
  components: [
    singleTargetComponent({
      actionType: 'assassin.assassinate',
      actionCommand: 'assassinate',
      actionVerb: 'unstoppably assassinate a target',
      actionTags: ['unblockable'],
    }),
    ammoComponent(1, 'You cannot assassinate anyone else for the rest of the game.'),
    (base) => ({
      id: 'assassin',
      name: 'Assassin',
      description:
        'Unstoppably assassinate a player at night (ignores blocks, protects, and bulletproof).',
      onNightPreBlock: (ctx) => {
        base.onNightPreBlock(ctx);
        const action = ctx.nightActions.find(
          (a) => a.actorId === ctx.player.id && a.actionType === 'assassin.assassinate',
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
          unstoppable: true,
          reason: `Assassinated N${ctx.state.day}`,
        });
      },
    }),
  ],
};
