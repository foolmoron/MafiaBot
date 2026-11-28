import type { JsonPrimitive } from '@mafiabot/utils';
import type { MessageBlock } from '../core/blocks.js';
import type { GameEffect } from '../core/effects.js';
import type {
  ChannelId,
  GameRegistry,
  GameState,
  KillIntent,
  NightAction,
  NightActionTag,
  PlayerId,
  PlayerState,
  ProtectIntent,
} from '../core/types.js';

export interface HookContext {
  readonly state: GameState;
  readonly player: PlayerState;
  readonly role: ResolvedRole;
  readonly registry: GameRegistry;
  readonly nightActions: NightAction[];
  readonly killIntents: KillIntent[];
  readonly protectIntents: ProtectIntent[];
  readonly getPlayer: (id: PlayerId) => PlayerState | undefined;
  readonly resolvePlayerRole: (player: PlayerState) => ResolvedRole;
  readonly getPlayerState: (key: string) => JsonPrimitive | readonly JsonPrimitive[] | undefined;
  readonly setPlayerState: (key: string, value: JsonPrimitive | readonly JsonPrimitive[]) => void;
  readonly emit: (effect: GameEffect) => void;
  readonly sendDm: (playerId: PlayerId, blocks: readonly MessageBlock[]) => void;
  readonly sendMain: (blocks: readonly MessageBlock[]) => void;
  readonly addKill: (intent: Omit<KillIntent, 'id'>) => void;
  readonly addProtect: (intent: ProtectIntent) => void;
  readonly dmChannelId: (playerId: PlayerId) => ChannelId;
  readonly mainChannelId: ChannelId;
  readonly nextRandomInt: (maxExclusive: number) => number;
}

export interface ResolvedRole {
  readonly id: string;
  readonly name: string;
  readonly trueName?: string;
  readonly description: string;
  readonly ammo?: number;
  readonly bulletproof?: boolean;
  readonly forceInnocent?: boolean;
  readonly hasGun?: boolean;
  readonly mustDoAction?: boolean;
  readonly canSelfTarget?: boolean;
  readonly targetCount: 0 | 1 | 2;
  readonly actionType?: string;
  readonly actionCommand?: string;
  readonly actionVerb?: string;
  readonly actionTags?: readonly NightActionTag[];
  readonly sharedChannel?: string;
  readonly innocenceModifier?: (innocent: boolean) => boolean;
  readonly canAct: (ctx: HookContext) => true | string;
  readonly onGameStart: (ctx: HookContext) => void;
  readonly onDayStart: (ctx: HookContext) => void;
  readonly onLynched: (ctx: HookContext, hammerPlayerId?: PlayerId) => void;
  readonly onNightStart: (ctx: HookContext) => void;
  readonly onNightPreBlock: (ctx: HookContext) => void;
  readonly onNightBlockRedirect: (ctx: HookContext) => void;
  readonly onNightRedirect: (ctx: HookContext) => void;
  readonly onNightBlock: (ctx: HookContext) => void;
  readonly onNightAction: (ctx: HookContext) => void;
  readonly onNightPostAction: (ctx: HookContext) => void;
  readonly onForceNightAction: (ctx: HookContext) => void;
}

export type RoleComponent = (base: ResolvedRole) => Partial<ResolvedRole>;

const noop = (): void => {};

export const baseRole: ResolvedRole = {
  id: 'base',
  name: 'Base',
  description: '',
  targetCount: 0,
  canSelfTarget: true,
  canAct: () => true,
  onGameStart: noop,
  onDayStart: noop,
  onLynched: noop,
  onNightStart: noop,
  onNightPreBlock: noop,
  onNightBlockRedirect: noop,
  onNightRedirect: noop,
  onNightBlock: noop,
  onNightAction: noop,
  onNightPostAction: noop,
  onForceNightAction: noop,
};

export function resolveRole(components: readonly RoleComponent[]): ResolvedRole {
  let current: ResolvedRole = baseRole;
  for (const component of components) {
    current = { ...current, ...component(current) };
  }
  return current;
}
