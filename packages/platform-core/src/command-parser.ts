import type { InputCommand } from './input.js';

export interface NamedPlayerRef {
  readonly id: string;
  readonly name: string;
}

export type ParsedSlashCommand =
  | { readonly kind: 'command'; readonly command: InputCommand }
  | { readonly kind: 'error'; readonly message: string }
  | { readonly kind: 'not-command' };

function resolvePlayerId(rawTarget: string, players: readonly NamedPlayerRef[]): string | null {
  const cleaned = rawTarget.trim().replace(/^@/, '');
  if (!cleaned) {
    return null;
  }
  const lower = cleaned.toLowerCase();

  const byId = players.find((p) => p.id === cleaned);
  if (byId) {
    return byId.id;
  }

  const exactName = players.find((p) => p.name.toLowerCase() === lower);
  if (exactName) {
    return exactName.id;
  }

  const prefixMatches = players.filter((p) => p.name.toLowerCase().startsWith(lower));
  if (prefixMatches.length === 1 && prefixMatches[0]) {
    return prefixMatches[0].id;
  }

  return null;
}

export function parseSlashCommand(
  text: string,
  players: readonly NamedPlayerRef[],
): ParsedSlashCommand {
  const trimmed = text.trim();
  if (!trimmed.startsWith('/')) {
    return { kind: 'not-command' };
  }

  const parts = trimmed.slice(1).split(/\s+/);
  const cmd = (parts[0] ?? '').toLowerCase();
  const args = parts.slice(1);

  switch (cmd) {
    case 'create':
      return { kind: 'command', command: { type: 'game.create' } };
    case 'join':
      return { kind: 'command', command: { type: 'player.join' } };
    case 'leave':
      return { kind: 'command', command: { type: 'player.leave' } };
    case 'start':
      return { kind: 'command', command: { type: 'game.start' } };
    case 'confirm':
      return { kind: 'command', command: { type: 'player.confirm' } };
    case 'unvote':
      return { kind: 'command', command: { type: 'vote.remove' } };
    case 'nolynch':
    case 'no-lynch':
      return { kind: 'command', command: { type: 'vote.noLynch' } };
    case 'vote': {
      const targetArg = args.join(' ').trim();
      if (!targetArg) {
        return { kind: 'error', message: 'Usage: /vote <player name>' };
      }
      if (targetArg.toLowerCase() === 'nolynch' || targetArg.toLowerCase() === 'no-lynch') {
        return { kind: 'command', command: { type: 'vote.noLynch' } };
      }
      const targetId = resolvePlayerId(targetArg, players);
      if (!targetId) {
        return { kind: 'error', message: `Could not find player "${targetArg}".` };
      }
      return { kind: 'command', command: { type: 'vote.cast', targetId } };
    }
    case 'action':
    case 'kill':
    case 'check':
    case 'protect':
    case 'block': {
      if (args.length === 0) {
        return { kind: 'error', message: `Usage: /${cmd} <player name>` };
      }
      const targetIds: string[] = [];
      for (const arg of args) {
        const resolved = resolvePlayerId(arg, players);
        if (!resolved) {
          return { kind: 'error', message: `Could not find player "${arg}".` };
        }
        targetIds.push(resolved);
      }
      return { kind: 'command', command: { type: 'night.action', targetIds } };
    }
    case 'cancel':
      return { kind: 'command', command: { type: 'night.cancel' } };
    case 'none':
    case 'pass':
      return { kind: 'command', command: { type: 'night.none' } };
    case 'players':
      return { kind: 'command', command: { type: 'info.players' } };
    case 'votes':
      return { kind: 'command', command: { type: 'info.votes' } };
    case 'role':
      return { kind: 'command', command: { type: 'info.role' } };
    case 'help':
      return { kind: 'command', command: { type: 'info.help' } };
    case 'feedback': {
      const description = args.join(' ').trim();
      if (!description) {
        return { kind: 'error', message: 'Usage: /feedback <description>' };
      }
      return { kind: 'command', command: { type: 'feedback.submit', description } };
    }
    default:
      return {
        kind: 'error',
        message: `Unknown command "/${cmd}". Type /help for available commands.`,
      };
  }
}
