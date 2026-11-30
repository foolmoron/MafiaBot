import type { ChatPlatformAdapter, InputDispatcher } from '@mafiabot/platform-core';
import { hasProp, isObj } from '@mafiabot/utils';
import {
  buildDiscordFeedbackSubmission,
  MAFIA_COMMAND_DEFINITION,
  parseDiscordInteraction,
  type BuildDiscordFeedbackOptions,
  type DiscordAttachmentPayload,
  type DiscordInteractionPayload,
  type ParseDiscordInteractionOptions,
} from './commands';
import { createDiscordRenderer } from './renderer';
import {
  createDiscordChannelService,
  DiscordApiError,
  DiscordRateLimitError,
  type DiscordApiErrorOptions,
  type DiscordRateLimitErrorOptions,
  type DiscordRateLimitReason,
  type DiscordRestConfig,
} from './rest';
import { verifyDiscordSignature } from './verify';

export {
  buildDiscordFeedbackSubmission,
  MAFIA_COMMAND_DEFINITION,
  parseDiscordInteraction,
  verifyDiscordSignature,
  type BuildDiscordFeedbackOptions,
  type DiscordAttachmentPayload,
  type DiscordInteractionPayload,
  type ParseDiscordInteractionOptions,
};
export { createDiscordRenderer } from './renderer';
export {
  createDiscordChannelService,
  DiscordApiError,
  DiscordRateLimitError,
  type DiscordApiErrorOptions,
  type DiscordRateLimitErrorOptions,
  type DiscordRateLimitReason,
  type DiscordRestConfig,
};

export interface DiscordAdapterConfig extends DiscordRestConfig {
  readonly publicKey: string;
  readonly now?: (() => number) | undefined;
  readonly version?: string | undefined;
}

const INTERACTION_TYPE_PING = 1;
const INTERACTION_RESPONSE_PONG = 1;
const INTERACTION_RESPONSE_CHANNEL_MESSAGE = 4;
const EPHEMERAL_FLAG = 64;

export function createDiscordAdapter(config: DiscordAdapterConfig): ChatPlatformAdapter {
  const channels = createDiscordChannelService(config);
  const renderer = createDiscordRenderer();
  const now = config.now ?? (() => Date.now());

  return {
    platform: 'discord',
    channels,
    renderer,

    async handleIncoming(request: Request, dispatch: InputDispatcher): Promise<Response> {
      if (request.method !== 'POST') {
        return new Response('Method Not Allowed', { status: 405 });
      }

      const signature = request.headers.get('X-Signature-Ed25519');
      const timestamp = request.headers.get('X-Signature-Timestamp');
      if (!signature || !timestamp) {
        return new Response('Missing signature headers', { status: 401 });
      }

      const rawBody = await request.text();
      const valid = await verifyDiscordSignature(config.publicKey, signature, timestamp, rawBody);
      if (!valid) {
        return new Response('Invalid request signature', { status: 401 });
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(rawBody);
      } catch {
        return new Response('Invalid JSON body', { status: 400 });
      }

      if (!isObj(parsed) || Array.isArray(parsed) || !hasProp(parsed, 'type', 'number')) {
        return new Response('Invalid interaction payload', { status: 400 });
      }

      const interaction = parsed as DiscordInteractionPayload;

      if (interaction.type === INTERACTION_TYPE_PING) {
        return Response.json({ type: INTERACTION_RESPONSE_PONG });
      }

      const inputEvent = parseDiscordInteraction(interaction, now(), { version: config.version });
      if (!inputEvent) {
        return Response.json({
          type: INTERACTION_RESPONSE_CHANNEL_MESSAGE,
          data: { content: 'Unsupported command.', flags: EPHEMERAL_FLAG },
        });
      }

      const result = await dispatch(inputEvent);
      return Response.json({
        type: INTERACTION_RESPONSE_CHANNEL_MESSAGE,
        data: {
          content: result?.reply ?? 'OK',
          ...(result?.ephemeral ? { flags: EPHEMERAL_FLAG } : {}),
        },
      });
    },
  };
}
