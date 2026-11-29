import type { FactionId, PlayerId, PlayerState, RoleId } from '@mafiabot/engine';
import { describe, expect, it } from 'vitest';
import { parseSlashCommand } from './command-parser.js';

const players: readonly PlayerState[] = [
  {
    id: 'p1' as PlayerId,
    name: 'SydneyAWeb',
    alive: true,
    factionId: 'town' as FactionId,
    roleId: 'villager' as RoleId,
    modIds: [],
    confirmed: false,
    state: {},
  },
  {
    id: 'p2' as PlayerId,
    name: 'DevinJacks',
    alive: true,
    factionId: 'mafia' as FactionId,
    roleId: 'mafioso' as RoleId,
    modIds: [],
    confirmed: false,
    state: {},
  },
];

describe('parseSlashCommand', () => {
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
