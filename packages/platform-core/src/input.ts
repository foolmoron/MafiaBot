import { z } from 'zod';
import { feedbackAttachmentSchema, feedbackContextSchema } from './feedback.js';
import type { PlatformChannelId, PlatformId, PlatformUserId } from './types.js';

export const inputCommandSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('game.create') }),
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
  z.object({ type: z.literal('info.votes') }),
  z.object({ type: z.literal('info.players') }),
  z.object({ type: z.literal('info.role') }),
  z.object({ type: z.literal('info.help') }),
  z.object({
    type: z.literal('feedback.submit'),
    description: z.string().trim().min(1).max(4000),
    screenshot: feedbackAttachmentSchema.nullable().optional(),
    version: z.string().trim().min(1).max(128).optional(),
    context: feedbackContextSchema.optional(),
  }),
]);

export type InputCommand = z.infer<typeof inputCommandSchema>;

export interface InputEventBase {
  readonly platform: PlatformId;
  readonly channelId: PlatformChannelId;
  readonly contextId?: string;
  readonly userId: PlatformUserId;
  readonly userName: string;
  readonly timestampMs: number;
}

export type InputEvent = InputEventBase & InputCommand;

export interface InputDispatchResult {
  readonly reply?: string;
  readonly ephemeral?: boolean;
}

export type InputDispatcher = (event: InputEvent) => Promise<InputDispatchResult | void>;
