import { mention, paragraph, text } from '../core/blocks.js';
import type { RoleDefinition, RoleId } from '../core/types.js';
import { singleTargetComponent } from '../components/target.js';

export const watcherRole: RoleDefinition = {
  id: 'watcher' as RoleId,
  components: [
    singleTargetComponent({
      actionType: 'watcher.watch',
      actionCommand: 'watch',
      actionVerb: 'see who visited a target tonight',
    }),
    (base) => ({
      id: 'watcher',
      name: 'Watcher',
      description: 'Watch a player at night to see who targeted them.',
      onNightAction: (ctx) => {
        base.onNightAction(ctx);
        const action = ctx.nightActions.find(
          (a) => a.actorId === ctx.player.id && a.actionType === 'watcher.watch',
        );
        const targetId = action?.targetIds[0];
        if (!targetId) {
          return;
        }
        const visitors = [
          ...new Set(
            ctx.nightActions
              .filter((a) => a.actorId !== ctx.player.id && a.targetIds.includes(targetId))
              .map((a) => a.actorId),
          ),
        ];
        if (visitors.length === 0) {
          ctx.sendDm(ctx.player.id, [
            paragraph(mention(targetId), text(' was not targeted by anyone last night.')),
          ]);
        } else {
          ctx.sendDm(ctx.player.id, [
            paragraph(
              mention(targetId),
              text(' was targeted by: '),
              ...visitors.flatMap((id, idx) =>
                idx === 0 ? [mention(id)] : [text(', '), mention(id)],
              ),
            ),
          ]);
        }
      },
    }),
  ],
};
