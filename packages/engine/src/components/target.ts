import { bold, mention, paragraph, text } from '../core/blocks.js';
import type { NightActionTag } from '../core/types.js';
import type { RoleComponent } from './types.js';

export interface TargetActionConfig {
  readonly actionType: string;
  readonly actionCommand: string;
  readonly actionVerb: string;
  readonly canSelfTarget?: boolean;
  readonly mustDoAction?: boolean;
  readonly actionTags?: readonly NightActionTag[];
}

export function singleTargetComponent(config: TargetActionConfig): RoleComponent {
  return (base) => ({
    targetCount: 1,
    actionType: config.actionType,
    actionCommand: config.actionCommand,
    actionVerb: config.actionVerb,
    canSelfTarget: config.canSelfTarget ?? true,
    mustDoAction: config.mustDoAction ?? false,
    ...(config.actionTags ? { actionTags: config.actionTags } : {}),
    onNightStart: (ctx) => {
      base.onNightStart(ctx);
      ctx.sendDm(ctx.player.id, [
        paragraph(
          text(`It is Night ${ctx.state.day}. Use `),
          bold(config.actionCommand),
          text(` to ${config.actionVerb}.`),
        ),
      ]);
    },
    onForceNightAction: (ctx) => {
      base.onForceNightAction(ctx);
      if (!ctx.role.mustDoAction || ctx.role.canAct(ctx) !== true) {
        return;
      }
      const candidates = ctx.state.players.filter(
        (p) => p.alive && (ctx.role.canSelfTarget !== false || p.id !== ctx.player.id),
      );
      if (candidates.length === 0) {
        return;
      }
      const chosen = candidates[ctx.nextRandomInt(candidates.length)];
      if (!chosen) {
        return;
      }
      ctx.nightActions.push({
        actorId: ctx.player.id,
        actionType: config.actionType,
        targetIds: [chosen.id],
        ...(config.actionTags ? { tags: config.actionTags } : {}),
      });
      ctx.sendDm(ctx.player.id, [
        paragraph(text('Time ran out; randomly targeting '), mention(chosen.id), text('.')),
      ]);
    },
  });
}

export function doubleTargetComponent(config: TargetActionConfig): RoleComponent {
  return (base) => ({
    targetCount: 2,
    actionType: config.actionType,
    actionCommand: config.actionCommand,
    actionVerb: config.actionVerb,
    canSelfTarget: config.canSelfTarget ?? false,
    mustDoAction: config.mustDoAction ?? false,
    ...(config.actionTags ? { actionTags: config.actionTags } : {}),
    onNightStart: (ctx) => {
      base.onNightStart(ctx);
      ctx.sendDm(ctx.player.id, [
        paragraph(
          text(`It is Night ${ctx.state.day}. Use `),
          bold(config.actionCommand),
          text(` with two targets to ${config.actionVerb}.`),
        ),
      ]);
    },
    onForceNightAction: (ctx) => {
      base.onForceNightAction(ctx);
      if (!ctx.role.mustDoAction || ctx.role.canAct(ctx) !== true) {
        return;
      }
      const candidates = ctx.state.players.filter(
        (p) => p.alive && (ctx.role.canSelfTarget !== false || p.id !== ctx.player.id),
      );
      if (candidates.length < 2) {
        return;
      }
      const idx1 = ctx.nextRandomInt(candidates.length);
      const first = candidates[idx1];
      const remaining = candidates.filter((_, idx) => idx !== idx1);
      const second = remaining[ctx.nextRandomInt(remaining.length)];
      if (!first || !second) {
        return;
      }
      ctx.nightActions.push({
        actorId: ctx.player.id,
        actionType: config.actionType,
        targetIds: [first.id, second.id],
        ...(config.actionTags ? { tags: config.actionTags } : {}),
      });
      ctx.sendDm(ctx.player.id, [
        paragraph(
          text('Time ran out; randomly targeting '),
          mention(first.id),
          text(' and '),
          mention(second.id),
          text('.'),
        ),
      ]);
    },
  });
}
