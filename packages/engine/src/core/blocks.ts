import type { PlayerId, PlayerState, Vote } from './types.js';

export type InlineNode =
  | { readonly type: 'text'; readonly text: string }
  | { readonly type: 'bold'; readonly text: string }
  | { readonly type: 'italic'; readonly text: string }
  | { readonly type: 'code'; readonly text: string }
  | { readonly type: 'mention'; readonly playerId: PlayerId }
  | { readonly type: 'lineBreak' };

export type MessageBlock =
  | { readonly type: 'heading'; readonly level: 1 | 2 | 3; readonly text: string }
  | { readonly type: 'paragraph'; readonly inlines: readonly InlineNode[] }
  | { readonly type: 'list'; readonly items: readonly (readonly InlineNode[])[] }
  | { readonly type: 'divider' };

export function text(value: string): InlineNode {
  return { type: 'text', text: value };
}

export function bold(value: string): InlineNode {
  return { type: 'bold', text: value };
}

export function italic(value: string): InlineNode {
  return { type: 'italic', text: value };
}

export function code(value: string): InlineNode {
  return { type: 'code', text: value };
}

export function mention(playerId: PlayerId): InlineNode {
  return { type: 'mention', playerId };
}

export function paragraph(...inlines: InlineNode[]): MessageBlock {
  return { type: 'paragraph', inlines };
}

export function heading(level: 1 | 2 | 3, value: string): MessageBlock {
  return { type: 'heading', level, text: value };
}

export function list(items: readonly (readonly InlineNode[])[]): MessageBlock {
  return { type: 'list', items };
}

export function majorityOf(aliveCount: number): number {
  return Math.floor(aliveCount / 2) + 1;
}

export function buildVoteTallyBlocks(
  votes: readonly Vote[],
  players: readonly PlayerState[],
): readonly MessageBlock[] {
  const aliveCount = players.filter((p) => p.alive).length;
  const required = majorityOf(aliveCount);
  const blocks: MessageBlock[] = [paragraph(bold(`${aliveCount} alive, ${required} to lynch.`))];

  if (votes.length === 0) {
    blocks.push(paragraph(italic('There are currently no votes.')));
    return blocks;
  }

  const byTarget = new Map<PlayerId | 'NO_LYNCH', Vote[]>();
  for (const vote of votes) {
    const existing = byTarget.get(vote.targetId) ?? [];
    existing.push(vote);
    byTarget.set(vote.targetId, existing);
  }

  const sortedGroups = [...byTarget.entries()].sort((a, b) => b[1].length - a[1].length);
  const items: (readonly InlineNode[])[] = sortedGroups.map(([targetId, groupVotes]) => {
    const sortedVoters = [...groupVotes].sort((a, b) => a.timestampMs - b.timestampMs);
    const voterNames = sortedVoters
      .map((v) => players.find((p) => p.id === v.voterId)?.name ?? v.voterId)
      .join(', ');
    const targetNode: InlineNode = targetId === 'NO_LYNCH' ? bold('NO LYNCH') : mention(targetId);
    return [bold(`(${groupVotes.length}) `), targetNode, text(`: ${voterNames}`)];
  });

  blocks.push(list(items));
  return blocks;
}

export function buildPlayerListBlocks(
  players: readonly PlayerState[],
  revealRoles: boolean,
): readonly MessageBlock[] {
  const items: (readonly InlineNode[])[] = players.map((player) => {
    const nodes: InlineNode[] = [mention(player.id), text(` (${player.name})`)];
    if (!player.alive) {
      nodes.push(text(` — ${player.deathReason ?? 'Dead'}`));
    }
    if (revealRoles) {
      const mods = player.modIds.length > 0 ? ` [${player.modIds.join(', ')}]` : '';
      nodes.push(text(` — `), bold(`${player.factionId} ${player.roleId}${mods}`));
    }
    return nodes;
  });

  return [heading(3, 'Players'), list(items)];
}
