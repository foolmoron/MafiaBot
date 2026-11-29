import type { InputEvent } from '@mafiabot/platform-core';

const SUBCOMMAND_TYPE = 1;
const USER_OPTION_TYPE = 6;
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

export interface DiscordInteractionPayload {
  readonly type: number;
  readonly guild_id?: string;
  readonly channel_id?: string;
  readonly member?: { readonly user?: DiscordUserPayload };
  readonly user?: DiscordUserPayload;
  readonly data?: {
    readonly name?: string;
    readonly options?: readonly DiscordInteractionOption[];
  };
}

function getOptionString(
  options: readonly DiscordInteractionOption[] | undefined,
  name: string,
): string | undefined {
  return options?.find((o) => o.name === name)?.value;
}

export function parseDiscordInteraction(
  interaction: DiscordInteractionPayload,
  timestampMs: number,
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
    default:
      return null;
  }
}
