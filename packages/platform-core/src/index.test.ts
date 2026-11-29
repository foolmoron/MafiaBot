import { describe, expect, it } from 'vitest';
import {
  clientMessageSchema,
  createPlainTextRenderer,
  parseSlashCommand,
  serverMessageSchema,
  type ChannelPermissions,
  type InputEvent,
  type NamedPlayerRef,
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
});
