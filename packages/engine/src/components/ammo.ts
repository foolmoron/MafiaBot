import type { RoleComponent } from './types.js';

export function ammoComponent(defaultAmmo: number, outOfAmmoMessage: string): RoleComponent {
  return (base) => ({
    ammo: base.ammo ?? defaultAmmo,
    onGameStart: (ctx) => {
      base.onGameStart(ctx);
      ctx.setPlayerState('ammo', ctx.role.ammo ?? defaultAmmo);
    },
    canAct: (ctx) => {
      const baseResult = base.canAct(ctx);
      if (baseResult !== true) {
        return baseResult;
      }
      const remaining = ctx.getPlayerState('ammo');
      return typeof remaining === 'number' && remaining > 0 ? true : outOfAmmoMessage;
    },
  });
}
