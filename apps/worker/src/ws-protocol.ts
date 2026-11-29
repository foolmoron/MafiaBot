import { z } from 'zod';
import type { MessageBlock, Phase } from '@mafiabot/engine';

export const CHANNEL_KINDS = ['main', 'group', 'dm'] as const;
export type ChannelKind = (typeof CHANNEL_KINDS)[number];

export const SENDER_KINDS = ['player', 'bot', 'system'] as const;
export type SenderKind = (typeof SENDER_KINDS)[number];

export const clientCommandSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('player.join') }),
  z.object({ type: z.literal('player.leave') }),
  z.object({ type: z.literal('game.start') }),
  z.object({ type: z.literal('player.confirm') }),
  z.object({ type: z.literal('vote.cast'), targetId: z.string().min(1) }),
  z.object({ type: z.literal('vote.remove') }),
  z.object({ type: z.literal('vote.noLynch') }),
  z.object({ type: z.literal('night.action'), targetIds: z.array(z.string().min(1)) }),
  z.object({ type: z.literal('night.cancel') }),
  z.object({ type: z.literal('night.none') }),
  z.object({ type: z.literal('info.players') }),
  z.object({ type: z.literal('info.votes') }),
  z.object({ type: z.literal('info.role') }),
  z.object({ type: z.literal('info.help') }),
]);

export type ClientCommand = z.infer<typeof clientCommandSchema>;

export const clientMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('auth'),
    token: z.string().min(1).max(128),
    name: z.string().trim().min(1).max(32),
  }),
  z.object({
    type: z.literal('chat.send'),
    channelId: z.string().min(1).max(128),
    text: z.string().trim().min(1).max(2000),
  }),
  z.object({
    type: z.literal('command'),
    channelId: z.string().min(1).max(128).optional(),
    command: clientCommandSchema,
  }),
  z.object({
    type: z.literal('ping'),
  }),
]);

export type ClientMessage = z.infer<typeof clientMessageSchema>;

export interface PublicPlayerView {
  readonly id: string;
  readonly name: string;
  readonly alive: boolean;
  readonly deathReason?: string;
  readonly confirmed: boolean;
  readonly online: boolean;
}

export interface SelfPlayerView {
  readonly id: string;
  readonly name: string;
  readonly inGame: boolean;
  readonly alive: boolean;
  readonly confirmed: boolean;
  readonly roleId?: string;
  readonly factionId?: string;
  readonly modIds: readonly string[];
}

export interface PublicVoteView {
  readonly voterId: string;
  readonly targetId: string;
  readonly timestampMs: number;
}

export interface PublicGameView {
  readonly id: string;
  readonly phase: Phase;
  readonly day: number;
  readonly hostId?: string;
  readonly players: readonly PublicPlayerView[];
  readonly votes: readonly PublicVoteView[];
  readonly winners?: readonly string[];
  readonly winningFactionIds?: readonly string[];
}

export interface ChannelView {
  readonly id: string;
  readonly kind: ChannelKind;
  readonly name: string;
  readonly canWrite: boolean;
}

export interface ChatMessageView {
  readonly id: string;
  readonly channelId: string;
  readonly senderId: string;
  readonly senderName: string;
  readonly senderKind: SenderKind;
  readonly text: string;
  readonly blocks?: readonly MessageBlock[];
  readonly timestampMs: number;
}

export type ServerMessage =
  | {
      readonly type: 'room.snapshot';
      readonly roomId: string;
      readonly self: SelfPlayerView;
      readonly game: PublicGameView;
      readonly channels: readonly ChannelView[];
      readonly messages: Readonly<Record<string, readonly ChatMessageView[]>>;
    }
  | {
      readonly type: 'room.state';
      readonly self: SelfPlayerView;
      readonly game: PublicGameView;
      readonly channels: readonly ChannelView[];
    }
  | {
      readonly type: 'chat.message';
      readonly message: ChatMessageView;
    }
  | {
      readonly type: 'error';
      readonly code: string;
      readonly message: string;
    }
  | {
      readonly type: 'pong';
    };
