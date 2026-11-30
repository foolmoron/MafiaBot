import { z } from 'zod';
import { channelKindSchema } from './channel.js';
import {
  feedbackReceiptSchema,
  feedbackSubmissionSchema,
  type FeedbackReceipt,
} from './feedback.js';
import { inputCommandSchema } from './input.js';
import { renderBlockSchema, type RenderBlock } from './renderer.js';

export const WS_ERROR_CODES = [
  'RATE_LIMITED',
  'PAYLOAD_TOO_LARGE',
  'FORBIDDEN',
  'BAD_REQUEST',
  'INTERNAL_ERROR',
  'INVALID_JSON',
  'INVALID_MESSAGE',
  'UNAUTHENTICATED',
  'CHANNEL_FORBIDDEN',
  'CHANNEL_READ_ONLY',
] as const;

export type WsErrorCode = (typeof WS_ERROR_CODES)[number] | (string & {});

export const GAME_PHASES = [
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
export const gamePhaseSchema = z.enum(GAME_PHASES);
export type GamePhase = z.infer<typeof gamePhaseSchema>;

export const SENDER_KINDS = ['player', 'bot', 'system'] as const;
export const senderKindSchema = z.enum(SENDER_KINDS);
export type SenderKind = z.infer<typeof senderKindSchema>;

export const createRoomResponseSchema = z.object({
  roomId: z.string().min(1),
});

export type CreateRoomResponse = z.infer<typeof createRoomResponseSchema>;

export const clientMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('auth'),
    token: z.string().min(1).max(128).optional(),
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
    command: inputCommandSchema,
  }),
  z.object({
    type: z.literal('feedback.submit'),
    submission: feedbackSubmissionSchema,
  }),
  z.object({
    type: z.literal('ping'),
  }),
]);

export type ClientMessage = z.infer<typeof clientMessageSchema>;

export const publicPlayerViewSchema = z.object({
  id: z.string(),
  name: z.string(),
  alive: z.boolean(),
  deathReason: z.string().optional(),
  confirmed: z.boolean(),
  online: z.boolean(),
});

export type PublicPlayerView = Readonly<z.infer<typeof publicPlayerViewSchema>>;

export const selfPlayerViewSchema = z.object({
  id: z.string(),
  name: z.string(),
  inGame: z.boolean(),
  alive: z.boolean(),
  confirmed: z.boolean(),
  roleId: z.string().optional(),
  factionId: z.string().optional(),
  modIds: z.array(z.string()),
});

export interface SelfPlayerView {
  readonly id: string;
  readonly name: string;
  readonly inGame: boolean;
  readonly alive: boolean;
  readonly confirmed: boolean;
  readonly roleId?: string | undefined;
  readonly factionId?: string | undefined;
  readonly modIds: readonly string[];
}

export const publicVoteViewSchema = z.object({
  voterId: z.string(),
  targetId: z.string(),
  timestampMs: z.number(),
});

export type PublicVoteView = Readonly<z.infer<typeof publicVoteViewSchema>>;

export const publicGameViewSchema = z.object({
  id: z.string(),
  version: z.string().min(1).default('dev'),
  phase: gamePhaseSchema,
  day: z.number(),
  hostId: z.string().optional(),
  players: z.array(publicPlayerViewSchema),
  votes: z.array(publicVoteViewSchema),
  winners: z.array(z.string()).optional(),
  winningFactionIds: z.array(z.string()).optional(),
});

export interface PublicGameView {
  readonly id: string;
  readonly version?: string | undefined;
  readonly phase: GamePhase;
  readonly day: number;
  readonly hostId?: string | undefined;
  readonly players: readonly PublicPlayerView[];
  readonly votes: readonly PublicVoteView[];
  readonly winners?: readonly string[] | undefined;
  readonly winningFactionIds?: readonly string[] | undefined;
}

export const channelViewSchema = z.object({
  id: z.string(),
  kind: channelKindSchema,
  name: z.string(),
  canWrite: z.boolean(),
});

export type ChannelView = Readonly<z.infer<typeof channelViewSchema>>;

export const chatMessageViewSchema = z.object({
  id: z.string(),
  channelId: z.string(),
  senderId: z.string(),
  senderName: z.string(),
  senderKind: senderKindSchema,
  text: z.string(),
  blocks: z.array(renderBlockSchema).optional(),
  timestampMs: z.number(),
});

export interface ChatMessageView {
  readonly id: string;
  readonly channelId: string;
  readonly senderId: string;
  readonly senderName: string;
  readonly senderKind: SenderKind;
  readonly text: string;
  readonly blocks?: readonly RenderBlock[] | undefined;
  readonly timestampMs: number;
}

export const serverMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('room.snapshot'),
    roomId: z.string(),
    self: selfPlayerViewSchema,
    game: publicGameViewSchema,
    channels: z.array(channelViewSchema),
    messages: z.record(z.string(), z.array(chatMessageViewSchema)),
  }),
  z.object({
    type: z.literal('room.state'),
    self: selfPlayerViewSchema,
    game: publicGameViewSchema,
    channels: z.array(channelViewSchema),
  }),
  z.object({
    type: z.literal('chat.message'),
    message: chatMessageViewSchema,
  }),
  z.object({
    type: z.literal('feedback.ack'),
    receipt: feedbackReceiptSchema,
  }),
  z.object({
    type: z.literal('error'),
    code: z
      .string()
      .min(1)
      .transform((code): WsErrorCode => code),
    message: z.string(),
    retryAfterMs: z.number().nonnegative().optional(),
  }),
  z.object({
    type: z.literal('pong'),
  }),
]);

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
      readonly type: 'feedback.ack';
      readonly receipt: FeedbackReceipt;
    }
  | {
      readonly type: 'error';
      readonly code: WsErrorCode;
      readonly message: string;
      readonly retryAfterMs?: number | undefined;
    }
  | {
      readonly type: 'pong';
    };
