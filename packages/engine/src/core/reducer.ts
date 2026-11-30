import type { JsonPrimitive, JsonRecord } from '@mafiabot/utils';
import {
  bold,
  buildVoteTallyBlocks,
  heading,
  mention,
  majorityOf,
  paragraph,
  text,
} from './blocks.js';
import { type HookContext, type ResolvedRole, resolveRole } from '../components/types.js';
import type { GameEffect } from './effects.js';
import { recordedInputSchema } from './schema.js';
import type {
  ChannelId,
  EngineEvent,
  FactionId,
  GameId,
  GameRegistry,
  GameState,
  KillIntent,
  NightAction,
  PlayerId,
  PlayerState,
  ProtectIntent,
  RecordedInput,
  RoleAssignment,
  RoleId,
  Vote,
} from './types.js';

export interface ReduceResult {
  readonly state: GameState;
  readonly effects: readonly GameEffect[];
}

export function mainChannelId(gameId: GameId): ChannelId {
  return `game:${gameId}:main` as ChannelId;
}

export function dmChannelId(gameId: GameId, playerId: PlayerId): ChannelId {
  return `game:${gameId}:dm:${playerId}` as ChannelId;
}

export function groupChannelId(gameId: GameId, groupKey: string): ChannelId {
  return `game:${gameId}:group:${groupKey}` as ChannelId;
}

export interface ReplayGameOptions {
  readonly roomId: string;
  readonly version?: string;
  readonly rngSeed?: number;
  readonly registry: GameRegistry;
}

function stepMulberry32(rngState: number): {
  readonly unitFloat: number;
  readonly nextState: number;
} {
  const nextState = (rngState + 0x6d2b79f5) >>> 0;
  let t = Math.imul(nextState ^ (nextState >>> 15), 1 | nextState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  const unitFloat = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { unitFloat, nextState };
}

export function createGameRoom(id: string, version = 'dev', seed = 0): GameState {
  if (version.trim().length === 0) {
    throw new Error('Game version must be a non-empty string');
  }
  const normalizedSeed = seed >>> 0;
  return {
    id: id as GameId,
    version,
    rngSeed: normalizedSeed,
    rngState: normalizedSeed,
    phase: 'lobby',
    day: 0,
    players: [],
    votes: [],
    voteHistory: [],
    nightActions: [],
    pendingKills: [],
    inputs: [],
  };
}

export function buildDefaultAssignments(
  players: readonly PlayerState[],
  options: { readonly nextRandomInt: (maxExclusive: number) => number },
): readonly RoleAssignment[] {
  const { nextRandomInt } = options;
  const shuffled = [...players];
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = nextRandomInt(i + 1);
    const tmp = shuffled[i];
    const swap = shuffled[j];
    if (tmp && swap) {
      shuffled[i] = swap;
      shuffled[j] = tmp;
    }
  }

  const mafiaCount = shuffled.length >= 6 ? 2 : 1;
  const assignments: RoleAssignment[] = [];

  for (let i = 0; i < shuffled.length; i += 1) {
    const player = shuffled[i];
    if (!player) {
      continue;
    }

    if (i < mafiaCount) {
      assignments.push({
        playerId: player.id,
        factionId: 'mafia' as FactionId,
        roleId: (i === 0 ? 'godfather' : 'vanilla') as RoleId,
      });
    } else if (i === mafiaCount && shuffled.length >= 4) {
      assignments.push({
        playerId: player.id,
        factionId: 'town' as FactionId,
        roleId: 'doctor' as RoleId,
      });
    } else if (i === mafiaCount + 1 && shuffled.length >= 5) {
      assignments.push({
        playerId: player.id,
        factionId: 'town' as FactionId,
        roleId: 'cop' as RoleId,
      });
    } else {
      assignments.push({
        playerId: player.id,
        factionId: 'town' as FactionId,
        roleId: 'vanilla' as RoleId,
      });
    }
  }

  return assignments;
}

export function resolvePlayerRole(player: PlayerState, registry: GameRegistry): ResolvedRole {
  const roleDef = registry.roles[player.roleId];
  const components = [...(roleDef?.components ?? [])];
  for (const modId of player.modIds) {
    const modDef = registry.mods[modId];
    if (modDef) {
      components.push(modDef.component);
    }
  }
  return resolveRole(components);
}

interface MutableContext {
  state: GameState;
  players: PlayerState[];
  nightActions: NightAction[];
  killIntents: KillIntent[];
  protectIntents: ProtectIntent[];
  pendingKills: KillIntent[];
  effects: GameEffect[];
  killCounter: number;
  readonly registry: GameRegistry;
  readonly nextRandomInt: (maxExclusive: number) => number;
}

function makeHookContext(m: MutableContext, playerIndex: number): HookContext {
  const player = m.players[playerIndex];
  if (!player) {
    throw new Error(`Player index ${playerIndex} out of bounds`);
  }
  const role = resolvePlayerRole(player, m.registry);
  const mainId = mainChannelId(m.state.id);

  return {
    get state() {
      return { ...m.state, players: m.players, nightActions: m.nightActions };
    },
    get player() {
      return m.players[playerIndex] ?? player;
    },
    role,
    registry: m.registry,
    nightActions: m.nightActions,
    killIntents: m.killIntents,
    protectIntents: m.protectIntents,
    getPlayer: (id) => m.players.find((p) => p.id === id),
    resolvePlayerRole: (p) => resolvePlayerRole(p, m.registry),
    getPlayerState: (key) => m.players[playerIndex]?.state[key],
    setPlayerState: (key, value: JsonPrimitive | readonly JsonPrimitive[]) => {
      const current = m.players[playerIndex];
      if (!current) {
        return;
      }
      const nextState: JsonRecord = { ...current.state, [key]: value };
      m.players[playerIndex] = { ...current, state: nextState };
    },
    emit: (effect) => {
      m.effects.push(effect);
    },
    sendDm: (playerId, blocks) => {
      m.effects.push({
        type: 'message.send',
        channelId: dmChannelId(m.state.id, playerId),
        blocks,
      });
    },
    sendMain: (blocks) => {
      m.effects.push({
        type: 'message.send',
        channelId: mainId,
        blocks,
      });
    },
    addKill: (intent) => {
      m.killCounter += 1;
      m.killIntents.push({ ...intent, id: `kill-${m.state.day}-${m.killCounter}` });
    },
    addProtect: (intent) => {
      m.protectIntents.push(intent);
    },
    dmChannelId: (playerId) => dmChannelId(m.state.id, playerId),
    mainChannelId: mainId,
    nextRandomInt: m.nextRandomInt,
  };
}

function checkVictory(m: MutableContext): boolean {
  const snapshot: GameState = { ...m.state, players: m.players };
  const winners: PlayerId[] = [];
  const winningFactionSet = new Set<FactionId>();

  for (const player of m.players) {
    const faction = m.registry.factions[player.factionId];
    if (faction && faction.isVictory(snapshot, player)) {
      winners.push(player.id);
      winningFactionSet.add(player.factionId);
    }
  }

  if (winners.length === 0) {
    return false;
  }

  const winningFactionIds = [...winningFactionSet];
  m.state = {
    ...m.state,
    phase: 'game-over',
    players: m.players,
    winners,
    winningFactionIds,
  };
  m.effects.push({
    type: 'message.send',
    channelId: mainChannelId(m.state.id),
    blocks: [
      heading(2, 'Game Over!'),
      paragraph(text('Winning factions: '), bold(winningFactionIds.join(', '))),
    ],
  });
  m.effects.push({
    type: 'game.ended',
    winners,
    winningFactionIds,
  });
  return true;
}

function startDay(m: MutableContext): void {
  const nextDay = m.state.day + 1;
  m.state = {
    ...m.state,
    phase: 'day',
    day: nextDay,
    votes: [],
    nightActions: [],
  };
  m.nightActions = [];

  const aliveCount = m.players.filter((p) => p.alive).length;
  m.effects.push({
    type: 'message.send',
    channelId: mainChannelId(m.state.id),
    blocks: [
      heading(2, `Day ${nextDay}`),
      paragraph(bold(`${aliveCount} alive, ${majorityOf(aliveCount)} to lynch.`)),
    ],
  });

  for (let i = 0; i < m.players.length; i += 1) {
    const p = m.players[i];
    if (p?.alive) {
      const ctx = makeHookContext(m, i);
      ctx.role.onDayStart(ctx);
    }
  }
}

function startNight(m: MutableContext): void {
  m.state = {
    ...m.state,
    phase: 'night',
    nightActions: [],
  };
  m.nightActions = [];

  m.effects.push({
    type: 'message.send',
    channelId: mainChannelId(m.state.id),
    blocks: [
      heading(2, `Night ${m.state.day}`),
      paragraph(text('Night has fallen. Submit your night actions via DM.')),
    ],
  });

  for (let i = 0; i < m.players.length; i += 1) {
    const p = m.players[i];
    if (p?.alive) {
      const ctx = makeHookContext(m, i);
      ctx.setPlayerState('didAction', false);
      ctx.setPlayerState('noAction', false);
      ctx.role.onNightStart(ctx);
    }
  }
}

function startGamePlaying(m: MutableContext): void {
  const mainId = mainChannelId(m.state.id);
  m.effects.push({
    type: 'channel.create',
    channelId: mainId,
    kind: 'main',
    name: `mafia-${m.state.id}`,
  });

  // Group channels by faction (sharedChannel: true) and by role/mod sharedChannel (e.g. mason)
  const groupMembers = new Map<string, { name: string; members: PlayerId[] }>();

  for (let i = 0; i < m.players.length; i += 1) {
    const p = m.players[i];
    if (!p) {
      continue;
    }
    const role = resolvePlayerRole(p, m.registry);
    const faction = m.registry.factions[p.factionId];

    m.effects.push({ type: 'channel.addMember', channelId: mainId, playerId: p.id });

    // Send Role Card DM
    m.effects.push({
      type: 'message.send',
      channelId: dmChannelId(m.state.id, p.id),
      blocks: [
        heading(3, `Your Role: ${faction?.name ?? p.factionId} ${role.name}`),
        paragraph(text(role.description)),
      ],
    });

    if (faction?.sharedChannel) {
      const key = `faction:${p.factionId}`;
      const entry = groupMembers.get(key) ?? { name: `${faction.name} Chat`, members: [] };
      entry.members.push(p.id);
      groupMembers.set(key, entry);
    }

    if (role.sharedChannel) {
      const key = `role:${role.sharedChannel}`;
      const entry = groupMembers.get(key) ?? { name: `${role.sharedChannel} Chat`, members: [] };
      entry.members.push(p.id);
      groupMembers.set(key, entry);
    }
  }

  for (const [key, group] of groupMembers.entries()) {
    const chId = groupChannelId(m.state.id, key);
    m.effects.push({ type: 'channel.create', channelId: chId, kind: 'group', name: group.name });
    for (const memberId of group.members) {
      m.effects.push({ type: 'channel.addMember', channelId: chId, playerId: memberId });
      m.effects.push({
        type: 'channel.setPermission',
        channelId: chId,
        playerId: memberId,
        read: true,
        write: true,
      });
    }
  }

  for (let i = 0; i < m.players.length; i += 1) {
    const ctx = makeHookContext(m, i);
    ctx.role.onGameStart(ctx);
  }

  startDay(m);
}

function killPlayer(m: MutableContext, targetId: PlayerId, reason: string): boolean {
  const idx = m.players.findIndex((p) => p.id === targetId);
  const target = m.players[idx];
  if (!target || !target.alive) {
    return false;
  }
  m.players[idx] = { ...target, alive: false, deathReason: reason };
  m.effects.push({
    type: 'channel.setPermission',
    channelId: mainChannelId(m.state.id),
    playerId: target.id,
    write: false,
  });
  return true;
}

function resolveDayEnd(
  m: MutableContext,
  lynchTargetId: PlayerId | 'NO_LYNCH',
  hammerPlayerId?: PlayerId,
): void {
  m.state = {
    ...m.state,
    phase: 'day-end',
    voteHistory: [...m.state.voteHistory, { day: m.state.day, votes: m.state.votes }],
  };

  if (lynchTargetId === 'NO_LYNCH') {
    m.effects.push({
      type: 'message.send',
      channelId: mainChannelId(m.state.id),
      blocks: [paragraph(text('No one was lynched today.'))],
    });
  } else {
    const idx = m.players.findIndex((p) => p.id === lynchTargetId);
    const lynched = m.players[idx];
    if (lynched && lynched.alive) {
      const ctx = makeHookContext(m, idx);
      ctx.role.onLynched(ctx, hammerPlayerId);
      killPlayer(m, lynched.id, `Lynched D${m.state.day}`);
      const role = resolvePlayerRole(lynched, m.registry);
      const faction = m.registry.factions[lynched.factionId];
      m.effects.push({
        type: 'message.send',
        channelId: mainChannelId(m.state.id),
        blocks: [
          paragraph(
            mention(lynched.id),
            text(', the '),
            bold(`${faction?.name ?? lynched.factionId} ${role.trueName ?? role.name}`),
            text(', was lynched!'),
          ),
        ],
      });

      // Apply any immediate kills triggered by onLynched (e.g. Bomb)
      for (const intent of m.killIntents) {
        if (killPlayer(m, intent.targetId, intent.reason)) {
          m.effects.push({
            type: 'message.send',
            channelId: mainChannelId(m.state.id),
            blocks: [paragraph(mention(intent.targetId), text(` died (${intent.reason})!`))],
          });
        }
      }
      m.killIntents = [];
    }
  }

  if (!checkVictory(m)) {
    startNight(m);
  }
}

function resolveNight(m: MutableContext): void {
  // 1. night-pre-block: advance pending delayed kills + run onNightPreBlock
  m.state = { ...m.state, phase: 'night-pre-block' };
  const remainingPending: KillIntent[] = [];
  for (const pending of m.pendingKills) {
    const nextDelay = (pending.delayDays ?? 1) - 1;
    if (nextDelay <= 0) {
      m.killIntents.push({ ...pending, delayDays: 0 });
    } else {
      remainingPending.push({ ...pending, delayDays: nextDelay });
    }
  }
  m.pendingKills = remainingPending;

  for (let i = 0; i < m.players.length; i += 1) {
    if (m.players[i]?.alive) {
      const ctx = makeHookContext(m, i);
      ctx.role.onNightPreBlock(ctx);
    }
  }

  // 2. night-block-redirect
  m.state = { ...m.state, phase: 'night-block-redirect' };
  for (let i = 0; i < m.players.length; i += 1) {
    if (m.players[i]?.alive) {
      const ctx = makeHookContext(m, i);
      ctx.role.onNightBlockRedirect(ctx);
    }
  }

  // 3. night-redirect
  m.state = { ...m.state, phase: 'night-redirect' };
  for (let i = 0; i < m.players.length; i += 1) {
    if (m.players[i]?.alive) {
      const ctx = makeHookContext(m, i);
      ctx.role.onNightRedirect(ctx);
    }
  }

  // 4. night-block
  m.state = { ...m.state, phase: 'night-block' };
  for (let i = 0; i < m.players.length; i += 1) {
    if (m.players[i]?.alive) {
      const ctx = makeHookContext(m, i);
      ctx.role.onNightBlock(ctx);
    }
  }

  // 5. night-action
  m.state = { ...m.state, phase: 'night-action' };
  for (let i = 0; i < m.players.length; i += 1) {
    if (m.players[i]?.alive) {
      const ctx = makeHookContext(m, i);
      ctx.role.onNightAction(ctx);
    }
  }

  // 6. night-post-action
  m.state = { ...m.state, phase: 'night-post-action' };
  for (let i = 0; i < m.players.length; i += 1) {
    if (m.players[i]?.alive) {
      const ctx = makeHookContext(m, i);
      ctx.role.onNightPostAction(ctx);
    }
  }

  // 7. night-resolve
  m.state = { ...m.state, phase: 'night-resolve' };
  const diedTonight: { playerId: PlayerId; reason: string }[] = [];

  for (const intent of m.killIntents) {
    if ((intent.delayDays ?? 0) > 0) {
      m.pendingKills.push(intent);
      continue;
    }

    const target = m.players.find((p) => p.id === intent.targetId);
    if (!target || !target.alive) {
      continue;
    }

    if (!intent.unstoppable) {
      const isProtectable = intent.protectable !== false;
      const protectsOnTarget = m.protectIntents.filter((p) => p.targetId === target.id);
      const hasDoctorProtect = isProtectable && protectsOnTarget.some((p) => p.kind === 'protect');
      if (hasDoctorProtect) {
        continue;
      }

      const guard = isProtectable ? protectsOnTarget.find((p) => p.kind === 'guard') : undefined;
      if (guard) {
        if (killPlayer(m, guard.sourceId, `Guarding N${m.state.day}`)) {
          diedTonight.push({ playerId: guard.sourceId, reason: `Guarding N${m.state.day}` });
        }
        continue;
      }

      const targetRole = resolvePlayerRole(target, m.registry);
      if (intent.bulletproofable && targetRole.bulletproof) {
        continue;
      }
    }

    if (killPlayer(m, target.id, intent.reason)) {
      diedTonight.push({ playerId: target.id, reason: intent.reason });
    }
  }

  // 8. night-end
  m.state = { ...m.state, phase: 'night-end', pendingKills: m.pendingKills };
  if (diedTonight.length === 0) {
    m.effects.push({
      type: 'message.send',
      channelId: mainChannelId(m.state.id),
      blocks: [paragraph(text('No one died last night!'))],
    });
  } else {
    for (const death of diedTonight) {
      const deadPlayer = m.players.find((p) => p.id === death.playerId);
      if (!deadPlayer) {
        continue;
      }
      const role = resolvePlayerRole(deadPlayer, m.registry);
      const faction = m.registry.factions[deadPlayer.factionId];
      m.effects.push({
        type: 'message.send',
        channelId: mainChannelId(m.state.id),
        blocks: [
          paragraph(
            mention(deadPlayer.id),
            text(', the '),
            bold(`${faction?.name ?? deadPlayer.factionId} ${role.trueName ?? role.name}`),
            text(`, died last night (${death.reason})!`),
          ),
        ],
      });
    }
  }

  if (!checkVictory(m)) {
    startDay(m);
  }
}

function areAllNightActionsComplete(m: MutableContext): boolean {
  for (let i = 0; i < m.players.length; i += 1) {
    const p = m.players[i];
    if (!p?.alive) {
      continue;
    }
    const ctx = makeHookContext(m, i);
    if (ctx.role.targetCount === 0) {
      continue;
    }
    if (ctx.role.canAct(ctx) !== true) {
      continue;
    }
    const done = Boolean(p.state.didAction) || Boolean(p.state.noAction);
    if (!done) {
      return false;
    }
  }
  return true;
}

export function reduce(state: GameState, event: EngineEvent, registry: GameRegistry): ReduceResult {
  let rngState = state.rngState >>> 0;
  const nextRandomInt = (maxExclusive: number): number => {
    if (!Number.isInteger(maxExclusive) || maxExclusive <= 0) {
      throw new Error(`maxExclusive must be a positive integer, got ${maxExclusive}`);
    }
    const stepped = stepMulberry32(rngState);
    rngState = stepped.nextState;
    return Math.floor(stepped.unitFloat * maxExclusive);
  };

  const m: MutableContext = {
    state,
    players: [...state.players],
    nightActions: [...state.nightActions],
    killIntents: [],
    protectIntents: [],
    pendingKills: [...state.pendingKills],
    effects: [],
    killCounter: 0,
    registry,
    nextRandomInt,
  };

  switch (event.type) {
    case 'player.join': {
      if (m.state.phase !== 'lobby') {
        break;
      }
      if (m.players.some((p) => p.id === event.playerId)) {
        break;
      }
      const newPlayer: PlayerState = {
        id: event.playerId,
        name: event.name,
        alive: true,
        factionId: 'town' as FactionId,
        roleId: 'vanilla' as RoleId,
        modIds: [],
        confirmed: false,
        state: {},
      };
      m.players.push(newPlayer);
      m.state = {
        ...m.state,
        hostId: m.state.hostId ?? event.playerId,
        players: m.players,
      };
      break;
    }

    case 'player.leave': {
      if (m.state.phase !== 'lobby') {
        break;
      }
      m.players = m.players.filter((p) => p.id !== event.playerId);
      m.state = { ...m.state, players: m.players };
      break;
    }

    case 'game.start': {
      if (m.state.phase !== 'lobby') {
        break;
      }
      const assignmentMap = new Map(event.assignments.map((a) => [a.playerId, a]));
      m.players = m.players.map((p) => {
        const assigned = assignmentMap.get(p.id);
        if (!assigned) {
          return p;
        }
        return {
          ...p,
          factionId: assigned.factionId,
          roleId: assigned.roleId,
          modIds: assigned.modIds ?? [],
          confirmed: !event.requireConfirm,
        };
      });
      m.state = { ...m.state, players: m.players };

      if (event.requireConfirm) {
        m.state = { ...m.state, phase: 'confirming' };
      } else {
        startGamePlaying(m);
      }
      break;
    }

    case 'player.confirm': {
      if (m.state.phase !== 'confirming') {
        break;
      }
      m.players = m.players.map((p) => (p.id === event.playerId ? { ...p, confirmed: true } : p));
      m.state = { ...m.state, players: m.players };
      if (m.players.every((p) => p.confirmed)) {
        startGamePlaying(m);
      }
      break;
    }

    case 'vote.cast': {
      if (m.state.phase !== 'day') {
        break;
      }
      const voter = m.players.find((p) => p.id === event.voterId && p.alive);
      if (!voter) {
        break;
      }
      if (event.targetId !== 'NO_LYNCH') {
        const target = m.players.find((p) => p.id === event.targetId && p.alive);
        if (!target || target.id === voter.id) {
          break;
        }
      }

      const filteredVotes = m.state.votes.filter((v) => v.voterId !== event.voterId);
      const nextVote: Vote = {
        voterId: event.voterId,
        targetId: event.targetId,
        timestampMs: event.timestampMs,
      };
      const nextVotes = [...filteredVotes, nextVote];
      m.state = { ...m.state, votes: nextVotes };

      m.effects.push({
        type: 'message.send',
        channelId: mainChannelId(m.state.id),
        blocks: buildVoteTallyBlocks(nextVotes, m.players),
      });

      const aliveCount = m.players.filter((p) => p.alive).length;
      const required = majorityOf(aliveCount);
      const votesForTarget = nextVotes.filter((v) => v.targetId === event.targetId).length;
      if (votesForTarget >= required) {
        resolveDayEnd(m, event.targetId, event.voterId);
      }
      break;
    }

    case 'vote.remove': {
      if (m.state.phase !== 'day') {
        break;
      }
      const nextVotes = m.state.votes.filter((v) => v.voterId !== event.voterId);
      m.state = { ...m.state, votes: nextVotes };
      m.effects.push({
        type: 'message.send',
        channelId: mainChannelId(m.state.id),
        blocks: buildVoteTallyBlocks(nextVotes, m.players),
      });
      break;
    }

    case 'night.action': {
      if (m.state.phase !== 'night') {
        break;
      }
      const actorIdx = m.players.findIndex((p) => p.id === event.actorId && p.alive);
      if (actorIdx === -1) {
        break;
      }
      const ctx = makeHookContext(m, actorIdx);
      if (ctx.role.targetCount === 0 || !ctx.role.actionType) {
        break;
      }
      const canActResult = ctx.role.canAct(ctx);
      if (canActResult !== true) {
        ctx.sendDm(event.actorId, [paragraph(text(canActResult))]);
        break;
      }
      if (event.targetIds.length !== ctx.role.targetCount) {
        break;
      }
      const allValid = event.targetIds.every((tid) => {
        const target = m.players.find((p) => p.id === tid && p.alive);
        if (!target) {
          return false;
        }
        if (ctx.role.canSelfTarget === false && tid === event.actorId) {
          return false;
        }
        return true;
      });
      if (!allValid) {
        break;
      }
      if (ctx.role.targetCount === 2 && event.targetIds[0] === event.targetIds[1]) {
        break;
      }

      m.nightActions = m.nightActions.filter(
        (a) => !(a.actorId === event.actorId && a.actionType === ctx.role.actionType),
      );
      m.nightActions.push({
        actorId: event.actorId,
        actionType: ctx.role.actionType,
        targetIds: [...event.targetIds],
        ...(ctx.role.actionTags ? { tags: ctx.role.actionTags } : {}),
      });
      ctx.setPlayerState('didAction', true);
      ctx.setPlayerState('noAction', false);

      if (areAllNightActionsComplete(m)) {
        resolveNight(m);
      }
      break;
    }

    case 'night.cancel': {
      if (m.state.phase !== 'night') {
        break;
      }
      const actorIdx = m.players.findIndex((p) => p.id === event.actorId && p.alive);
      if (actorIdx === -1) {
        break;
      }
      const ctx = makeHookContext(m, actorIdx);
      m.nightActions = m.nightActions.filter((a) => a.actorId !== event.actorId);
      ctx.setPlayerState('didAction', false);
      break;
    }

    case 'night.none': {
      if (m.state.phase !== 'night') {
        break;
      }
      const actorIdx = m.players.findIndex((p) => p.id === event.actorId && p.alive);
      if (actorIdx === -1) {
        break;
      }
      const ctx = makeHookContext(m, actorIdx);
      if (ctx.role.mustDoAction) {
        break;
      }
      m.nightActions = m.nightActions.filter((a) => a.actorId !== event.actorId);
      ctx.setPlayerState('didAction', false);
      ctx.setPlayerState('noAction', true);

      if (areAllNightActionsComplete(m)) {
        resolveNight(m);
      }
      break;
    }

    case 'phase.timeout': {
      if (m.state.phase === 'day') {
        resolveDayEnd(m, 'NO_LYNCH');
      } else if (m.state.phase === 'night') {
        for (let i = 0; i < m.players.length; i += 1) {
          const p = m.players[i];
          if (!p?.alive) {
            continue;
          }
          const done = Boolean(p.state.didAction) || Boolean(p.state.noAction);
          if (!done) {
            const ctx = makeHookContext(m, i);
            ctx.role.onForceNightAction(ctx);
          }
        }
        resolveNight(m);
      }
      break;
    }
  }

  return {
    state: {
      ...m.state,
      rngState,
      players: m.players,
      nightActions: m.nightActions,
      pendingKills: m.pendingKills,
      inputs: [...m.state.inputs, event],
    },
    effects: m.effects,
  };
}

export function replayGame(
  inputs: readonly RecordedInput[],
  options: ReplayGameOptions,
): GameState {
  let state = createGameRoom(options.roomId, options.version, options.rngSeed);

  for (let i = 0; i < inputs.length; i += 1) {
    const parsed = recordedInputSchema.safeParse(inputs[i]);
    if (!parsed.success) {
      throw new Error(`Invalid recorded input at index ${i}: ${parsed.error.message}`, {
        cause: parsed.error,
      });
    }

    const result = reduce(state, parsed.data, options.registry);
    state = result.state;
  }

  return state;
}

export function replayFromState(state: GameState, registry: GameRegistry): GameState {
  return replayGame(state.inputs, {
    roomId: state.id,
    version: state.version,
    rngSeed: state.rngSeed,
    registry,
  });
}
