import type { Brand, JsonRecord } from '@mafiabot/utils';
import type { RoleComponent } from '../components/types.js';

export type GameId = Brand<string, 'GameId'>;
export type PlayerId = Brand<string, 'PlayerId'>;
export type ChannelId = Brand<string, 'ChannelId'>;
export type RoleId = Brand<string, 'RoleId'>;
export type ModId = Brand<string, 'ModId'>;
export type FactionId = Brand<string, 'FactionId'>;

export const PHASES = [
  'lobby',
  'confirming',
  'day',
  'day-end',
  'night',
  'night-pre-block',
  'night-block-redirect',
  'night-redirect',
  'night-block',
  'night-action',
  'night-post-action',
  'night-resolve',
  'night-end',
  'game-over',
] as const;

export type Phase = (typeof PHASES)[number];

export function isNightPhase(phase: Phase): boolean {
  return phase === 'night' || phase.startsWith('night-');
}

export type KillKind = 'kill' | 'lynch' | 'bomb';

export interface KillIntent {
  readonly id: string;
  readonly targetId: PlayerId;
  readonly sourceId?: PlayerId;
  readonly kind: KillKind;
  readonly unstoppable?: boolean;
  readonly bulletproofable?: boolean;
  readonly protectable?: boolean;
  readonly delayDays?: number;
  readonly reason: string;
}

export interface ProtectIntent {
  readonly targetId: PlayerId;
  readonly sourceId: PlayerId;
  readonly kind: 'protect' | 'guard';
}

export type NightActionTag = 'redirect' | 'unblockable';

export interface NightAction {
  readonly actorId: PlayerId;
  readonly actionType: string;
  readonly targetIds: readonly PlayerId[];
  readonly tags?: readonly NightActionTag[];
}

export interface Vote {
  readonly voterId: PlayerId;
  readonly targetId: PlayerId | 'NO_LYNCH';
  readonly timestampMs: number;
}

export interface DayVoteRecord {
  readonly day: number;
  readonly votes: readonly Vote[];
}

export interface PlayerState {
  readonly id: PlayerId;
  readonly name: string;
  readonly alive: boolean;
  readonly deathReason?: string;
  readonly factionId: FactionId;
  readonly roleId: RoleId;
  readonly modIds: readonly ModId[];
  readonly confirmed: boolean;
  readonly state: JsonRecord;
}

export interface RoleAssignment {
  readonly playerId: PlayerId;
  readonly factionId: FactionId;
  readonly roleId: RoleId;
  readonly modIds?: readonly ModId[];
}

export interface GameState {
  readonly id: GameId;
  readonly version: string;
  readonly rngSeed: number;
  readonly rngState: number;
  readonly phase: Phase;
  readonly day: number;
  readonly hostId?: PlayerId;
  readonly players: readonly PlayerState[];
  readonly votes: readonly Vote[];
  readonly voteHistory: readonly DayVoteRecord[];
  readonly nightActions: readonly NightAction[];
  readonly pendingKills: readonly KillIntent[];
  readonly inputs: readonly RecordedInput[];
  readonly winners?: readonly PlayerId[];
  readonly winningFactionIds?: readonly FactionId[];
}

export type EngineEvent =
  | {
      readonly type: 'player.join';
      readonly playerId: PlayerId;
      readonly name: string;
      readonly timestampMs: number;
    }
  | {
      readonly type: 'player.leave';
      readonly playerId: PlayerId;
      readonly timestampMs: number;
    }
  | {
      readonly type: 'game.start';
      readonly assignments: readonly RoleAssignment[];
      readonly requireConfirm?: boolean;
      readonly timestampMs: number;
    }
  | {
      readonly type: 'player.confirm';
      readonly playerId: PlayerId;
      readonly timestampMs: number;
    }
  | {
      readonly type: 'vote.cast';
      readonly voterId: PlayerId;
      readonly targetId: PlayerId | 'NO_LYNCH';
      readonly timestampMs: number;
    }
  | {
      readonly type: 'vote.remove';
      readonly voterId: PlayerId;
      readonly timestampMs: number;
    }
  | {
      readonly type: 'night.action';
      readonly actorId: PlayerId;
      readonly targetIds: readonly PlayerId[];
      readonly timestampMs: number;
    }
  | {
      readonly type: 'night.cancel';
      readonly actorId: PlayerId;
      readonly timestampMs: number;
    }
  | {
      readonly type: 'night.none';
      readonly actorId: PlayerId;
      readonly timestampMs: number;
    }
  | {
      readonly type: 'phase.timeout';
      readonly timestampMs: number;
    };

export type RecordedInput = EngineEvent;

export interface FactionDefinition {
  readonly id: FactionId;
  readonly name: string;
  readonly description: string;
  readonly sharedChannel?: boolean;
  readonly isVictory: (state: GameState, player: PlayerState) => boolean;
}

export interface RoleDefinition {
  readonly id: RoleId;
  readonly components: readonly RoleComponent[];
}

export interface ModDefinition {
  readonly id: ModId;
  readonly name: string;
  readonly description: string;
  readonly component: RoleComponent;
}

export interface GameRegistry {
  readonly factions: Readonly<Record<string, FactionDefinition>>;
  readonly roles: Readonly<Record<string, RoleDefinition>>;
  readonly mods: Readonly<Record<string, ModDefinition>>;
}
