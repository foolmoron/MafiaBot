import { mention, paragraph, text } from '../core/blocks.js';
import type { FactionId, RoleDefinition, RoleId } from '../core/types.js';
import { singleTargetComponent } from '../components/target.js';

export const gunsmithRole: RoleDefinition = {
  id: 'gunsmith' as RoleId,
  components: [
    singleTargetComponent({
      actionType: 'gunsmith.scan',
      actionCommand: 'scan',
      actionVerb: 'determine if the target has a gun',
    }),
    (base) => ({
      id: 'gunsmith',
      name: 'Gunsmith',
      description: 'Scan a player each night to determine if they have a gun.',
      onNightAction: (ctx) => {
        base.onNightAction(ctx);
        const action = ctx.nightActions.find(
          (a) => a.actorId === ctx.player.id && a.actionType === 'gunsmith.scan',
        );
        const targetId = action?.targetIds[0];
        if (!targetId) {
          return;
        }
        const target = ctx.getPlayer(targetId);
        if (!target) {
          return;
        }
        const targetRole = ctx.resolvePlayerRole(target);
        const hasGun =
          targetRole.hasGun !== undefined
            ? targetRole.hasGun
            : target.factionId === ('mafia' as FactionId);
        ctx.sendDm(ctx.player.id, [
          paragraph(
            text(hasGun ? 'You found a gun on ' : 'You did not find a gun on '),
            mention(target.id),
            text('.'),
          ),
        ]);
      },
    }),
  ],
};
