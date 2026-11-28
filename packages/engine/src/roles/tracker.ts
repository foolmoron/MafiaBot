import { mention, paragraph, text } from '../core/blocks.js';
import type { RoleId, RoleDefinition } from '../core/types.js';
import { singleTargetComponent } from '../components/target.js';

export const trackerRole: RoleDefinition = {
  id: 'tracker' as RoleId,
  components: [
    singleTargetComponent({
      actionType: 'tracker.track',
      actionCommand: 'track',
      actionVerb: 'see who a target visited tonight',
    }),
    (base) => ({
      id: 'tracker',
      name: 'Tracker',
      description: 'Track a player at night to see who they targeted.',
      onNightAction: (ctx) => {
        base.onNightAction(ctx);
        const action = ctx.nightActions.find(
          (a) => a.actorId === ctx.player.id && a.actionType === 'tracker.track',
        );
        const targetId = action?.targetIds[0];
        if (!targetId) {
          return;
        }
        const visited = [
          ...new Set(
            ctx.nightActions.filter((a) => a.actorId === targetId).flatMap((a) => a.targetIds),
          ),
        ];
        if (visited.length === 0) {
          ctx.sendDm(ctx.player.id, [
            paragraph(mention(targetId), text(' did not target anyone last night.')),
          ]);
        } else {
          ctx.sendDm(ctx.player.id, [
            paragraph(
              mention(targetId),
              text(' targeted: '),
              ...visited.flatMap((id, idx) =>
                idx === 0 ? [mention(id)] : [text(', '), mention(id)],
              ),
            ),
          ]);
        }
      },
    }),
  ],
};
