import type { RoleDefinition, RoleId } from '../core/types.js';

export const pgoRole: RoleDefinition = {
  id: 'pgo' as RoleId,
  components: [
    (base) => ({
      id: 'pgo',
      name: 'Paranoid Gun Owner',
      description: 'You shoot anyone who targets you at night.',
      hasGun: true,
      onNightAction: (ctx) => {
        base.onNightAction(ctx);
        const visitors = ctx.nightActions.filter(
          (a) => a.actorId !== ctx.player.id && a.targetIds.includes(ctx.player.id),
        );
        for (const visit of visitors) {
          ctx.addKill({
            targetId: visit.actorId,
            sourceId: ctx.player.id,
            kind: 'kill',
            bulletproofable: true,
            reason: `Shot by PGO N${ctx.state.day}`,
          });
        }
      },
    }),
  ],
};
