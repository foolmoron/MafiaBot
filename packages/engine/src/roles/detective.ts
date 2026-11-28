import { bold, mention, paragraph, text } from '../core/blocks.js';
import type { RoleId, RoleDefinition } from '../core/types.js';
import { singleTargetComponent } from '../components/target.js';

export const detectiveRole: RoleDefinition = {
  id: 'detective' as RoleId,
  components: [
    singleTargetComponent({
      actionType: 'detective.scan',
      actionCommand: 'scan',
      actionVerb: 'determine the role of a target',
    }),
    (base) => ({
      id: 'detective',
      name: 'Detective',
      description: 'Scan a player each night to learn their role.',
      hasGun: true,
      onNightAction: (ctx) => {
        base.onNightAction(ctx);
        const action = ctx.nightActions.find(
          (a) => a.actorId === ctx.player.id && a.actionType === 'detective.scan',
        );
        const targetId = action?.targetIds[0];
        if (!targetId) {
          return;
        }
        const target = ctx.getPlayer(targetId);
        if (!target) {
          return;
        }
        ctx.sendDm(ctx.player.id, [
          paragraph(
            text('You scanned '),
            mention(target.id),
            text("'s role as "),
            bold(target.roleId),
            text('!'),
          ),
        ]);
      },
    }),
  ],
};
