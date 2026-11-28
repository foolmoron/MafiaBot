import { bold, mention, paragraph, text } from '../core/blocks.js';
import type { RoleComponent } from '../components/types.js';
import type { RoleId, FactionId, RoleDefinition } from '../core/types.js';
import { singleTargetComponent } from '../components/target.js';

const copCoreComponent: RoleComponent = (base) => ({
  id: 'cop',
  name: 'Cop',
  description: 'Scan a player each night to determine whether they are innocent or scum.',
  hasGun: true,
  onNightAction: (ctx) => {
    base.onNightAction(ctx);
    const action = ctx.nightActions.find(
      (a) => a.actorId === ctx.player.id && a.actionType === 'cop.scan',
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
    let innocent =
      targetRole.forceInnocent !== undefined
        ? targetRole.forceInnocent
        : target.factionId !== ('mafia' as FactionId);
    if (ctx.role.innocenceModifier) {
      innocent = ctx.role.innocenceModifier(innocent);
    }
    ctx.sendDm(ctx.player.id, [
      paragraph(
        text('You scanned '),
        mention(target.id),
        text(' as '),
        bold(innocent ? 'INNOCENT' : 'SCUM'),
        text('!'),
      ),
    ]);
  },
});

export const copComponents: readonly RoleComponent[] = [
  singleTargetComponent({
    actionType: 'cop.scan',
    actionCommand: 'scan',
    actionVerb: 'determine the innocence of a target',
  }),
  copCoreComponent,
];

export const copRole: RoleDefinition = {
  id: 'cop' as RoleId,
  components: copComponents,
};

export const insaneCopRole: RoleDefinition = {
  id: 'insane-cop' as RoleId,
  components: [
    ...copComponents,
    () => ({
      id: 'insane-cop',
      trueName: 'Insane Cop',
      innocenceModifier: (innocent: boolean) => !innocent,
    }),
  ],
};

export const naiveCopRole: RoleDefinition = {
  id: 'naive-cop' as RoleId,
  components: [
    ...copComponents,
    () => ({
      id: 'naive-cop',
      trueName: 'Naive Cop',
      innocenceModifier: () => true,
    }),
  ],
};

export const paranoidCopRole: RoleDefinition = {
  id: 'paranoid-cop' as RoleId,
  components: [
    ...copComponents,
    () => ({
      id: 'paranoid-cop',
      trueName: 'Paranoid Cop',
      innocenceModifier: () => false,
    }),
  ],
};
