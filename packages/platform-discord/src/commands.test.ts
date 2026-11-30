import { describe, expect, it } from 'vitest';
import {
  buildDiscordFeedbackSubmission,
  MAFIA_COMMAND_DEFINITION,
  parseDiscordInteraction,
  type DiscordInteractionPayload,
} from './index.js';

describe('MAFIA_COMMAND_DEFINITION feedback subcommand', () => {
  it('defines /mafia feedback with required STRING description and optional ATTACHMENT screenshot', () => {
    const feedbackSub = MAFIA_COMMAND_DEFINITION.options.find((o) => o.name === 'feedback');
    expect(feedbackSub).toBeDefined();
    expect(feedbackSub?.type).toBe(1);
    expect(feedbackSub?.options).toEqual([
      {
        name: 'description',
        description: 'Describe the bug or feedback',
        type: 3,
        required: true,
      },
      {
        name: 'screenshot',
        description: 'Optional screenshot attachment',
        type: 11,
        required: false,
      },
    ]);
  });
});

describe('buildDiscordFeedbackSubmission & parseDiscordInteraction', () => {
  it('resolves attachment metadata from data.resolved.attachments into FeedbackAttachment', () => {
    const interaction: DiscordInteractionPayload = {
      type: 2,
      guild_id: 'guild-1',
      channel_id: 'ch-42',
      member: { user: { id: 'u-9', username: 'bob', global_name: 'Bob' } },
      data: {
        name: 'mafia',
        options: [
          {
            name: 'feedback',
            type: 1,
            options: [
              { name: 'description', type: 3, value: '  Night action button missing  ' },
              { name: 'screenshot', type: 11, value: 'att-777' },
            ],
          },
        ],
        resolved: {
          attachments: {
            'att-777': {
              id: 'att-777',
              filename: 'bug.png',
              content_type: 'image/png',
              size: 12345,
              url: 'https://cdn.discordapp.com/attachments/1/2/bug.png',
            },
          },
        },
      },
    };

    const submission = buildDiscordFeedbackSubmission(interaction, {
      timestampMs: 99_000,
      version: 'sha-abc',
    });
    expect(submission).toEqual({
      description: 'Night action button missing',
      screenshot: {
        filename: 'bug.png',
        contentType: 'image/png',
        url: 'https://cdn.discordapp.com/attachments/1/2/bug.png',
        sizeBytes: 12345,
      },
      version: 'sha-abc',
      context: {
        platform: 'discord',
        roomId: 'ch-42',
        channelId: 'ch-42',
        userId: 'u-9',
        userName: 'Bob',
        timestampMs: 99_000,
        extra: { guildId: 'guild-1' },
      },
    });

    const event = parseDiscordInteraction(interaction, 99_000, { version: 'sha-abc' });
    expect(event).toEqual({
      type: 'feedback.submit',
      platform: 'discord',
      channelId: 'ch-42',
      contextId: 'guild-1',
      userId: 'u-9',
      userName: 'Bob',
      timestampMs: 99_000,
      description: 'Night action button missing',
      screenshot: {
        filename: 'bug.png',
        contentType: 'image/png',
        url: 'https://cdn.discordapp.com/attachments/1/2/bug.png',
        sizeBytes: 12345,
      },
      version: 'sha-abc',
      context: {
        platform: 'discord',
        roomId: 'ch-42',
        channelId: 'ch-42',
        userId: 'u-9',
        userName: 'Bob',
        timestampMs: 99_000,
        extra: { guildId: 'guild-1' },
      },
    });
  });

  it('defaults screenshot to null when no attachment is supplied and falls back to dev version', () => {
    const interaction: DiscordInteractionPayload = {
      type: 2,
      channel_id: 'dm-1',
      user: { id: 'u-3', username: 'carol' },
      data: {
        name: 'mafia',
        options: [
          {
            name: 'feedback',
            type: 1,
            options: [{ name: 'description', type: 3, value: 'Role card typo' }],
          },
        ],
      },
    };

    const event = parseDiscordInteraction(interaction, 50_000);
    expect(event).toEqual({
      type: 'feedback.submit',
      platform: 'discord',
      channelId: 'dm-1',
      userId: 'u-3',
      userName: 'carol',
      timestampMs: 50_000,
      description: 'Role card typo',
      screenshot: null,
      version: 'dev',
      context: {
        platform: 'discord',
        roomId: 'dm-1',
        channelId: 'dm-1',
        userId: 'u-3',
        userName: 'carol',
        timestampMs: 50_000,
      },
    });
  });

  it('defaults contentType to application/octet-stream when attachment content_type is absent', () => {
    const interaction: DiscordInteractionPayload = {
      type: 2,
      channel_id: 'ch-1',
      user: { id: 'u-3', username: 'carol' },
      data: {
        name: 'mafia',
        options: [
          {
            name: 'feedback',
            type: 1,
            options: [
              { name: 'description', type: 3, value: 'Attached log' },
              { name: 'screenshot', type: 11, value: 'att-1' },
            ],
          },
        ],
        resolved: {
          attachments: {
            'att-1': {
              id: 'att-1',
              filename: 'trace.log',
              url: 'https://cdn.discordapp.com/trace.log',
            },
          },
        },
      },
    };

    const submission = buildDiscordFeedbackSubmission(interaction, { timestampMs: 123 });
    expect(submission?.screenshot).toEqual({
      filename: 'trace.log',
      contentType: 'application/octet-stream',
      url: 'https://cdn.discordapp.com/trace.log',
    });
  });

  it('rejects empty or whitespace-only feedback descriptions by returning null', () => {
    const interaction: DiscordInteractionPayload = {
      type: 2,
      channel_id: 'ch-1',
      user: { id: 'u-1', username: 'alice' },
      data: {
        name: 'mafia',
        options: [
          {
            name: 'feedback',
            type: 1,
            options: [{ name: 'description', type: 3, value: '   \n\t  ' }],
          },
        ],
      },
    };

    expect(buildDiscordFeedbackSubmission(interaction, { timestampMs: 100 })).toBeNull();
    expect(parseDiscordInteraction(interaction, 100)).toBeNull();
  });
});
