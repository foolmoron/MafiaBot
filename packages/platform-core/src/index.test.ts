import { describe, expect, it } from 'vitest';
import {
  clientMessageSchema,
  createPlainTextRenderer,
  feedbackAttachmentSchema,
  feedbackContextSchema,
  feedbackReceiptSchema,
  feedbackSubmissionSchema,
  inputCommandSchema,
  parseSlashCommand,
  publicGameViewSchema,
  serverMessageSchema,
  WS_ERROR_CODES,
  type ChannelPermissions,
  type ChatPlatformAdapter,
  type FeedbackSubmission,
  type InputEvent,
  type NamedPlayerRef,
  type PlatformClientAdapter,
  type RenderBlock,
} from './index.js';

describe('platform-core primitives', () => {
  it('models normalized InputEvent with timestampMs', () => {
    const event: InputEvent = {
      type: 'vote.cast',
      platform: 'discord',
      channelId: 'ch-1',
      userId: 'u-1',
      userName: 'Alice',
      targetId: 'u-2',
      timestampMs: 123456,
    };
    expect(event.type).toBe('vote.cast');
    expect(event.targetId).toBe('u-2');
  });

  it('models read and write channel permissions', () => {
    const perms: ChannelPermissions = { read: true, write: false };
    expect(perms.read).toBe(true);
    expect(perms.write).toBe(false);
  });

  it('renders semantic blocks to plain text with optional mention resolution', () => {
    const blocks: readonly RenderBlock[] = [
      { type: 'heading', level: 2, text: 'Day 1' },
      {
        type: 'paragraph',
        inlines: [
          { type: 'mention', playerId: 'u-1' },
          { type: 'text', text: ' joined' },
        ],
      },
      { type: 'divider' },
    ];
    const renderer = createPlainTextRenderer((id) => (id === 'u-1' ? 'Alice' : id));
    const rendered = renderer.render(blocks);
    expect(rendered.content).toBe('Day 1\n@Alice joined\n---');
    expect(rendered.blocks).toEqual(blocks);
  });

  it('validates client and server WebSocket messages via Zod schemas', () => {
    const cmd = clientMessageSchema.parse({
      type: 'command',
      channelId: 'main',
      command: { type: 'vote.cast', targetId: 'p2' },
    });
    expect(cmd.type).toBe('command');

    const msg = serverMessageSchema.parse({
      type: 'chat.message',
      message: {
        id: 'm1',
        channelId: 'main',
        senderId: 'mafiabot',
        senderName: 'MafiaBot',
        senderKind: 'bot',
        text: 'Day 1',
        blocks: [{ type: 'heading', level: 2, text: 'Day 1' }],
        timestampMs: 1000,
      },
    });
    expect(msg.type).toBe('chat.message');
  });
});

describe('parseSlashCommand', () => {
  const players: readonly NamedPlayerRef[] = [
    { id: 'p1', name: 'SydneyAWeb' },
    { id: 'p2', name: 'DevinJacks' },
  ];

  it('ignores normal chat messages', () => {
    expect(parseSlashCommand('hello town!', players)).toEqual({ kind: 'not-command' });
  });

  it('parses basic lobby and info commands', () => {
    expect(parseSlashCommand('/join', players)).toEqual({
      kind: 'command',
      command: { type: 'player.join' },
    });
    expect(parseSlashCommand('/start', players)).toEqual({
      kind: 'command',
      command: { type: 'game.start' },
    });
    expect(parseSlashCommand('/role', players)).toEqual({
      kind: 'command',
      command: { type: 'info.role' },
    });
    expect(parseSlashCommand('/nolynch', players)).toEqual({
      kind: 'command',
      command: { type: 'vote.noLynch' },
    });
  });

  it('resolves player names case-insensitively and by unique prefix for /vote and /action', () => {
    expect(parseSlashCommand('/vote @devinjacks', players)).toEqual({
      kind: 'command',
      command: { type: 'vote.cast', targetId: 'p2' },
    });
    expect(parseSlashCommand('/action syd', players)).toEqual({
      kind: 'command',
      command: { type: 'night.action', targetIds: ['p1'] },
    });
  });

  it('returns helpful error for unknown player or unknown command', () => {
    expect(parseSlashCommand('/vote nobody', players)).toEqual({
      kind: 'error',
      message: 'Could not find player "nobody".',
    });
    expect(parseSlashCommand('/bogus', players)).toEqual({
      kind: 'error',
      message: 'Unknown command "/bogus". Type /help for available commands.',
    });
  });

  it('parses /feedback with trimmed description and rejects empty /feedback', () => {
    expect(parseSlashCommand('/feedback   Night phase froze after vote  ', players)).toEqual({
      kind: 'command',
      command: { type: 'feedback.submit', description: 'Night phase froze after vote' },
    });
    expect(parseSlashCommand('/feedback', players)).toEqual({
      kind: 'error',
      message: 'Usage: /feedback <description>',
    });
    expect(parseSlashCommand('/feedback   ', players)).toEqual({
      kind: 'error',
      message: 'Usage: /feedback <description>',
    });
  });
});

describe('feedback contracts and WS protocol extensions', () => {
  const validSubmission: FeedbackSubmission = {
    description: 'Voting tally did not update after unvote',
    screenshot: {
      filename: 'screen.png',
      contentType: 'image/png',
      url: 'https://cdn.example.com/screen.png',
      sizeBytes: 2048,
    },
    gameState: { id: 'ROOM1', phase: 'day' },
    version: 'abc1234',
    context: {
      platform: 'ws',
      roomId: 'ROOM1',
      channelId: 'main',
      userId: 'u-1',
      userName: 'Alice',
      url: 'https://mafiabot.example/room/ROOM1',
      userAgent: 'TestBrowser/1.0',
      timestampMs: 1_700_000_000_000,
      extra: { phase: 'day' },
    },
  };

  it('validates feedback attachments, context, submissions, and receipts', () => {
    expect(
      feedbackAttachmentSchema.parse({
        filename: 'shot.png',
        contentType: 'image/png',
        dataUrl: 'data:image/png;base64,AAAA',
      }),
    ).toMatchObject({ filename: 'shot.png', contentType: 'image/png' });

    const parsedSubmission = feedbackSubmissionSchema.parse(validSubmission);
    expect(parsedSubmission.description).toBe(validSubmission.description);
    expect(parsedSubmission.screenshot?.filename).toBe('screen.png');

    const nullScreenshotSubmission = feedbackSubmissionSchema.parse({
      description: '  Minor typo in lobby  ',
      screenshot: null,
      version: 'dev',
      context: { platform: 'discord', timestampMs: 0 },
    });
    expect(nullScreenshotSubmission.description).toBe('Minor typo in lobby');
    expect(nullScreenshotSubmission.screenshot).toBeNull();

    expect(() =>
      feedbackSubmissionSchema.parse({
        description: '   ',
        screenshot: null,
        version: 'dev',
        context: { platform: 'ws', timestampMs: 100 },
      }),
    ).toThrow();

    expect(() =>
      feedbackContextSchema.parse({
        platform: 'ws',
        timestampMs: Number.POSITIVE_INFINITY,
      }),
    ).toThrow();

    expect(() =>
      feedbackContextSchema.parse({
        platform: 'ws',
        timestampMs: -1,
      }),
    ).toThrow();

    expect(
      feedbackReceiptSchema.parse({
        accepted: true,
        ticketId: 'ME-999',
        ticketUrl: 'https://linear.app/foolmoron/issue/ME-999',
        message: 'Ticket created',
      }),
    ).toEqual({
      accepted: true,
      ticketId: 'ME-999',
      ticketUrl: 'https://linear.app/foolmoron/issue/ME-999',
      message: 'Ticket created',
    });
  });

  it('enforces PlatformFeedbackTool on PlatformClientAdapter and ChatPlatformAdapter', async () => {
    const clientAdapter: PlatformClientAdapter<{ readonly text: string }> = {
      platform: 'ws',
      feedback: {
        collectFeedback: (input) =>
          Promise.resolve({
            description: input.text,
            screenshot: null,
            version: 'dev',
            context: { platform: 'ws', timestampMs: 123 },
          }),
        submitFeedback: () => Promise.resolve({ accepted: true, message: 'Submitted' }),
      },
    };
    const collected = await clientAdapter.feedback.collectFeedback({ text: 'Issue report' });
    expect(collected.description).toBe('Issue report');
    const receipt = await clientAdapter.feedback.submitFeedback(collected);
    expect(receipt.accepted).toBe(true);

    const chatAdapterShapeCheck: Pick<ChatPlatformAdapter, 'feedback'> = {
      feedback: {
        collectFeedback: (submission) => Promise.resolve(submission),
        submitFeedback: () => Promise.resolve({ accepted: true, message: 'OK' }),
      },
    };
    expect(chatAdapterShapeCheck.feedback).toBeDefined();
  });

  it('validates feedback.submit on inputCommandSchema', () => {
    const minimal = inputCommandSchema.parse({
      type: 'feedback.submit',
      description: 'Button disabled',
    });
    expect(minimal).toEqual({ type: 'feedback.submit', description: 'Button disabled' });

    const full = inputCommandSchema.parse({
      type: 'feedback.submit',
      description: 'Broken vote',
      screenshot: validSubmission.screenshot,
      version: 'sha-123',
      context: validSubmission.context,
    });
    expect(full.type).toBe('feedback.submit');

    expect(() =>
      inputCommandSchema.parse({
        type: 'feedback.submit',
        description: '   ',
      }),
    ).toThrow();
  });

  it('supports optional auth.token and feedback.submit in clientMessageSchema', () => {
    const authWithoutToken = clientMessageSchema.parse({
      type: 'auth',
      name: '  Alice  ',
    });
    expect(authWithoutToken).toEqual({ type: 'auth', name: 'Alice' });

    const authWithToken = clientMessageSchema.parse({
      type: 'auth',
      name: 'Alice',
      token: 'tok-123',
    });
    expect(authWithToken).toEqual({ type: 'auth', name: 'Alice', token: 'tok-123' });

    const wsFeedback = clientMessageSchema.parse({
      type: 'feedback.submit',
      submission: validSubmission,
    });
    expect(wsFeedback.type).toBe('feedback.submit');
  });

  it('defaults PublicGameView.version to dev and supports feedback.ack + rate-limit errors', () => {
    const defaultView = publicGameViewSchema.parse({
      id: 'ROOM1',
      phase: 'lobby',
      day: 0,
      players: [],
      votes: [],
    });
    expect(defaultView.version).toBe('dev');

    const explicitView = publicGameViewSchema.parse({
      id: 'ROOM1',
      version: 'commit-deadbeef',
      phase: 'day',
      day: 1,
      players: [],
      votes: [],
    });
    expect(explicitView.version).toBe('commit-deadbeef');

    const ack = serverMessageSchema.parse({
      type: 'feedback.ack',
      receipt: { accepted: true, ticketId: 'ME-101', message: 'Created' },
    });
    expect(ack.type).toBe('feedback.ack');

    expect(WS_ERROR_CODES).toContain('RATE_LIMITED');
    expect(WS_ERROR_CODES).toContain('PAYLOAD_TOO_LARGE');

    const rateLimited = serverMessageSchema.parse({
      type: 'error',
      code: 'RATE_LIMITED',
      message: 'Too many requests',
      retryAfterMs: 1500,
    });
    expect(rateLimited).toEqual({
      type: 'error',
      code: 'RATE_LIMITED',
      message: 'Too many requests',
      retryAfterMs: 1500,
    });

    expect(() =>
      serverMessageSchema.parse({
        type: 'error',
        code: 'RATE_LIMITED',
        message: 'Too many requests',
        retryAfterMs: -5,
      }),
    ).toThrow();
  });
});
