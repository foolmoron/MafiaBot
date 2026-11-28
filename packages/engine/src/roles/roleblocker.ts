import { singleTargetComponent } from '../components/target.js';
import type { RoleComponent } from '../components/types.js';
import { bold, paragraph } from '../core/blocks.js';
import type { RoleDefinition, RoleId } from '../core/types.js';

export function roleblockerCoreComponent(id: string, name: string): RoleComponent {
  return (base) => ({
    id,
    name,
    description:
      'Block a player from performing their night action. Your target is notified if an action was blocked.',
    onNightBlockRedirect: (ctx) => {
      base.onNightBlockRedirect(ctx);
      const action = ctx.nightActions.find(
        (a) => a.actorId === ctx.player.id && a.actionType === `${id}.block`,
      );
      const targetId = action?.targetIds[0];
      if (!targetId) {
        return;
      }
      const before = ctx.nightActions.length;
      for (let i = ctx.nightActions.length - 1; i >= 0; i -= 1) {
        const candidate = ctx.nightActions[i];
        if (
          candidate &&
          candidate.actorId === targetId &&
          candidate.tags?.includes('redirect') &&
          !candidate.tags?.includes('unblockable')
        ) {
          ctx.nightActions.splice(i, 1);
        }
      }
      if (ctx.nightActions.length !== before) {
        ctx.sendDm(targetId, [paragraph(bold('You have been roleblocked!'))]);
      }
    },
    onNightBlock: (ctx) => {
      base.onNightBlock(ctx);
      const action = ctx.nightActions.find(
        (a) => a.actorId === ctx.player.id && a.actionType === `${id}.block`,
      );
      const targetId = action?.targetIds[0];
      if (!targetId) {
        return;
      }
      const before = ctx.nightActions.length;
      for (let i = ctx.nightActions.length - 1; i >= 0; i -= 1) {
        const candidate = ctx.nightActions[i];
        if (
          candidate &&
          candidate.actorId === targetId &&
          !candidate.tags?.includes('unblockable')
        ) {
          ctx.nightActions.splice(i, 1);
        }
      }
      if (ctx.nightActions.length !== before) {
        ctx.sendDm(targetId, [paragraph(bold('You have been roleblocked!'))]);
      }
    },
  });
}

export const roleblockerRole: RoleDefinition = {
  id: 'roleblocker' as RoleId,
  components: [
    singleTargetComponent({
      actionType: 'roleblocker.block',
      actionCommand: 'block',
      actionVerb: 'block a target from performing their role',
    }),
    roleblockerCoreComponent('roleblocker', 'Roleblocker'),
  ],
};
