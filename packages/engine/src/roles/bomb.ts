import type { RoleDefinition, RoleId } from '../core/types.js';

export const bombRole: RoleDefinition = {
  id: 'bomb' as RoleId,
  components: [
    (base) => ({
      id: 'bomb',
      name: 'Bomb',
      description:
        'When you are lynched, you blow up and kill the player who cast the hammering vote.',
      onLynched: (ctx, hammerPlayerId) => {
        base.onLynched(ctx, hammerPlayerId);
        if (!hammerPlayerId) {
          return;
        }
        ctx.addKill({
          targetId: hammerPlayerId,
          sourceId: ctx.player.id,
          kind: 'bomb',
          unstoppable: true,
          reason: `Bombed D${ctx.state.day}`,
        });
      },
    }),
  ],
};
