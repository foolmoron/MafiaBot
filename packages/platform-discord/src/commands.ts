import type {
  FeedbackAttachment,
  FeedbackContext,
  FeedbackSubmission,
  InputEvent,
} from '@mafiabot/platform-core';
import { hasProp, isObj } from '@mafiabot/utils';

const SUBCOMMAND_TYPE = 1;
const STRING_OPTION_TYPE = 3;
const USER_OPTION_TYPE = 6;
const ATTACHMENT_OPTION_TYPE = 11;
const INTERACTION_TYPE_APPLICATION_COMMAND = 2;

export interface DiscordCommandOption {
  readonly name: string;
  readonly description: string;
  readonly type: number;
  readonly required?: boolean;
  readonly options?: readonly DiscordCommandOption[];
}

export interface DiscordSlashCommandDefinition {
  readonly name: string;
  readonly description: string;
  readonly options: readonly DiscordCommandOption[];
}

export const MAFIA_COMMAND_DEFINITION: DiscordSlashCommandDefinition = {
  name: 'mafia',
  description: 'Play MafiaBot',
  options: [
    {
      name: 'create',
      description: 'Create a new Mafia game in this channel',
      type: SUBCOMMAND_TYPE,
    },
    { name: 'join', description: 'Join the current Mafia game', type: SUBCOMMAND_TYPE },
    { name: 'leave', description: 'Leave the current Mafia game', type: SUBCOMMAND_TYPE },
    { name: 'start', description: 'Start the Mafia game', type: SUBCOMMAND_TYPE },
    { name: 'confirm', description: 'Confirm your role to begin the game', type: SUBCOMMAND_TYPE },
    {
      name: 'vote',
      description: 'Vote to lynch a player',
      type: SUBCOMMAND_TYPE,
      options: [
        {
          name: 'player',
          description: 'The @player to vote for',
          type: USER_OPTION_TYPE,
          required: true,
        },
      ],
    },
    { name: 'unvote', description: 'Remove your current vote', type: SUBCOMMAND_TYPE },
    { name: 'nolynch', description: 'Vote for no lynch today', type: SUBCOMMAND_TYPE },
    {
      name: 'action',
      description: 'Submit your night action',
      type: SUBCOMMAND_TYPE,
      options: [
        {
          name: 'player',
          description: 'Primary @player target',
          type: USER_OPTION_TYPE,
          required: true,
        },
        {
          name: 'player2',
          description: 'Secondary @player target (for 2-target roles like Bus Driver)',
          type: USER_OPTION_TYPE,
          required: false,
        },
      ],
    },
    { name: 'noaction', description: 'Take no night action tonight', type: SUBCOMMAND_TYPE },
    { name: 'cancel', description: 'Cancel your submitted night action', type: SUBCOMMAND_TYPE },
    { name: 'votes', description: 'Show the current vote tally', type: SUBCOMMAND_TYPE },
    { name: 'players', description: 'Show the player list', type: SUBCOMMAND_TYPE },
    { name: 'role', description: 'View your role card', type: SUBCOMMAND_TYPE },
    {
      name: 'feedback',
      description: 'Submit feedback or a bug report with an optional screenshot',
      type: SUBCOMMAND_TYPE,
      options: [
        {
          name: 'description',
          description: 'Describe the bug or feedback',
          type: STRING_OPTION_TYPE,
          required: true,
        },
        {
          name: 'screenshot',
          description: 'Optional screenshot attachment',
          type: ATTACHMENT_OPTION_TYPE,
          required: false,
        },
      ],
    },
  ],
};

interface DiscordInteractionOption {
  readonly name: string;
  readonly type: number;
  readonly value?: string;
  readonly options?: readonly DiscordInteractionOption[];
}

interface DiscordUserPayload {
  readonly id: string;
  readonly username: string;
  readonly global_name?: string | null;
}

export interface DiscordAttachmentPayload {
  readonly id: string;
  readonly filename: string;
  readonly content_type?: string | undefined;
  readonly size?: number | undefined;
  readonly url: string;
  readonly proxy_url?: string | undefined;
}

export interface DiscordInteractionPayload {
  readonly type: number;
  readonly guild_id?: string | undefined;
  readonly channel_id?: string | undefined;
  readonly member?: { readonly user?: DiscordUserPayload | undefined } | undefined;
  readonly user?: DiscordUserPayload | undefined;
  readonly data?:
    | {
        readonly name?: string | undefined;
        readonly options?: readonly DiscordInteractionOption[] | undefined;
        readonly resolved?:
          | {
              readonly attachments?: Readonly<Record<string, DiscordAttachmentPayload>> | undefined;
            }
          | undefined;
      }
    | undefined;
}

export interface BuildDiscordFeedbackOptions {
  readonly timestampMs?: number | undefined;
  readonly version?: string | undefined;
}

export interface ParseDiscordInteractionOptions {
  readonly version?: string | undefined;
}

function getOptionString(
  options: readonly DiscordInteractionOption[] | undefined,
  name: string,
): string | undefined {
  return options?.find((o) => o.name === name)?.value;
}

function resolveAttachmentOption(
  interaction: DiscordInteractionPayload,
  subcommandOptions: readonly DiscordInteractionOption[] | undefined,
): FeedbackAttachment | null {
  const attachmentId = getOptionString(subcommandOptions, 'screenshot');
  if (!attachmentId) {
    return null;
  }
  const rawAttachment: unknown = interaction.data?.resolved?.attachments?.[attachmentId];
  if (
    !isObj(rawAttachment) ||
    !hasProp(rawAttachment, 'filename', 'string') ||
    rawAttachment.filename.trim().length === 0 ||
    !hasProp(rawAttachment, 'url', 'string') ||
    rawAttachment.url.trim().length === 0
  ) {
    return null;
  }

  const contentType =
    hasProp(rawAttachment, 'content_type', 'string') && rawAttachment.content_type.trim().length > 0
      ? rawAttachment.content_type.trim()
      : 'application/octet-stream';
  const sizeBytes =
    hasProp(rawAttachment, 'size', 'number') &&
    Number.isInteger(rawAttachment.size) &&
    rawAttachment.size >= 0
      ? rawAttachment.size
      : undefined;

  return {
    filename: rawAttachment.filename.trim(),
    contentType,
    url: rawAttachment.url.trim(),
    ...(sizeBytes !== undefined ? { sizeBytes } : {}),
  };
}

export function buildDiscordFeedbackSubmission(
  interaction: DiscordInteractionPayload,
  options?: BuildDiscordFeedbackOptions,
): FeedbackSubmission | null {
  if (
    interaction.type !== INTERACTION_TYPE_APPLICATION_COMMAND ||
    interaction.data?.name !== 'mafia'
  ) {
    return null;
  }
  const subcommand = interaction.data.options?.[0];
  const user = interaction.member?.user ?? interaction.user;
  const channelId = interaction.channel_id;
  if (!subcommand || subcommand.name !== 'feedback' || !user || !channelId) {
    return null;
  }

  const description = getOptionString(subcommand.options, 'description')?.trim();
  if (!description) {
    return null;
  }

  const screenshot = resolveAttachmentOption(interaction, subcommand.options);
  const timestampMs = options?.timestampMs ?? Date.now();
  const version = options?.version?.trim() || 'dev';
  const context: FeedbackContext = {
    platform: 'discord',
    roomId: channelId,
    channelId,
    userId: user.id,
    userName: user.global_name ?? user.username,
    timestampMs,
    ...(interaction.guild_id ? { extra: { guildId: interaction.guild_id } } : {}),
  };

  return {
    description,
    screenshot,
    version,
    context,
  };
}

export function parseDiscordInteraction(
  interaction: DiscordInteractionPayload,
  timestampMs: number,
  options?: ParseDiscordInteractionOptions,
): InputEvent | null {
  if (
    interaction.type !== INTERACTION_TYPE_APPLICATION_COMMAND ||
    interaction.data?.name !== 'mafia'
  ) {
    return null;
  }
  const subcommand = interaction.data.options?.[0];
  const user = interaction.member?.user ?? interaction.user;
  const channelId = interaction.channel_id;
  if (!subcommand || !user || !channelId) {
    return null;
  }

  const base = {
    platform: 'discord' as const,
    channelId,
    ...(interaction.guild_id ? { contextId: interaction.guild_id } : {}),
    userId: user.id,
    userName: user.global_name ?? user.username,
    timestampMs,
  };

  switch (subcommand.name) {
    case 'create':
      return { ...base, type: 'game.create' };
    case 'join':
      return { ...base, type: 'player.join' };
    case 'leave':
      return { ...base, type: 'player.leave' };
    case 'start':
      return { ...base, type: 'game.start' };
    case 'confirm':
      return { ...base, type: 'player.confirm' };
    case 'vote': {
      const targetId = getOptionString(subcommand.options, 'player');
      if (!targetId) {
        return null;
      }
      return { ...base, type: 'vote.cast', targetId };
    }
    case 'unvote':
      return { ...base, type: 'vote.remove' };
    case 'nolynch':
      return { ...base, type: 'vote.noLynch' };
    case 'action': {
      const target1 = getOptionString(subcommand.options, 'player');
      if (!target1) {
        return null;
      }
      const target2 = getOptionString(subcommand.options, 'player2');
      const targetIds = target2 ? [target1, target2] : [target1];
      return { ...base, type: 'night.action', targetIds };
    }
    case 'noaction':
      return { ...base, type: 'night.none' };
    case 'cancel':
      return { ...base, type: 'night.cancel' };
    case 'votes':
      return { ...base, type: 'info.votes' };
    case 'players':
      return { ...base, type: 'info.players' };
    case 'role':
      return { ...base, type: 'info.role' };
    case 'feedback': {
      const submission = buildDiscordFeedbackSubmission(interaction, {
        timestampMs,
        version: options?.version,
      });
      if (!submission) {
        return null;
      }
      return {
        ...base,
        type: 'feedback.submit',
        description: submission.description,
        screenshot: submission.screenshot,
        version: submission.version,
        context: submission.context,
      };
    }
    default:
      return null;
  }
}
