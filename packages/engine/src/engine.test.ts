import { describe, expect, it } from 'vitest';
import {
  createGameRoom,
  defaultRegistry,
  reduce,
  resolveRole,
  type ChannelId,
  type EngineEvent,
  type FactionId,
  type GameEffect,
  type GameState,
  type HookContext,
  type ModId,
  type PlayerId,
  type RoleAssignment,
  type RoleComponent,
  type RoleId,
} from './index.js';

const pid = (id: string): PlayerId => id as PlayerId;
const rid = (id: string): RoleId => id as RoleId;
const fid = (id: string): FactionId => id as FactionId;
const mid = (id: string): ModId => id as ModId;

function runSteps(
  initial: GameState,
  events: readonly EngineEvent[],
): { state: GameState; allEffects: GameEffect[]; lastEffects: readonly GameEffect[] } {
  let state = initial;
  const allEffects: GameEffect[] = [];
  let lastEffects: readonly GameEffect[] = [];
  for (const event of events) {
    const res = reduce(state, event, defaultRegistry, { nextRandomInt: () => 0 });
    state = res.state;
    lastEffects = res.effects;
    allEffects.push(...res.effects);
  }
  return { state, allEffects, lastEffects };
}

function setupGame(assignments: readonly RoleAssignment[]): {
  state: GameState;
  effects: readonly GameEffect[];
} {
  let state = createGameRoom('test-game');
  const events: EngineEvent[] = [
    ...assignments.map((a, i): EngineEvent => ({
      type: 'player.join',
      playerId: a.playerId,
      name: `Player ${i + 1}`,
      timestampMs: i + 1,
    })),
    {
      type: 'game.start',
      assignments,
      timestampMs: 100,
    },
  ];
  const { state: next, allEffects } = runSteps(state, events);
  return { state: next, effects: allEffects };
}

function dmTextsFor(effects: readonly GameEffect[], playerId: PlayerId): string[] {
  return effects
    .filter(
      (e): e is Extract<GameEffect, { type: 'message.send' }> =>
        e.type === 'message.send' && e.channelId.endsWith(`:dm:${playerId}`),
    )
    .map((e) =>
      e.blocks
        .map((b) => {
          if (b.type === 'heading') {
            return b.text;
          }
          if (b.type === 'paragraph') {
            return b.inlines
              .map((n) =>
                n.type === 'mention' ? `@${n.playerId}` : n.type === 'lineBreak' ? '\n' : n.text,
              )
              .join('');
          }
          return '';
        })
        .join('\n'),
    );
}

describe('OOP RoleComponent stacking', () => {
  it('supports property callbacks and overriding hooks with or without calling base', () => {
    const calls: string[] = [];
    const compA: RoleComponent = () => ({
      id: 'a',
      ammo: 1,
      onDayStart: () => {
        calls.push('A');
      },
    });
    const compB: RoleComponent = (base) => ({
      ammo: (base.ammo ?? 0) * 2,
      onDayStart: (ctx) => {
        base.onDayStart(ctx);
        calls.push('B');
      },
    });
    const compC: RoleComponent = () => ({
      onDayStart: () => {
        calls.push('C-only');
      },
    });

    const stubState = createGameRoom('stub');
    const stubPlayer = {
      id: pid('p1'),
      name: 'Stub',
      alive: true,
      factionId: fid('town'),
      roleId: rid('vanilla'),
      modIds: [],
      confirmed: true,
      state: {},
    };
    const stackedAB = resolveRole([compA, compB]);
    const stubCtx: HookContext = {
      state: stubState,
      player: stubPlayer,
      role: stackedAB,
      registry: defaultRegistry,
      nightActions: [],
      killIntents: [],
      protectIntents: [],
      getPlayer: () => undefined,
      resolvePlayerRole: () => stackedAB,
      getPlayerState: () => undefined,
      setPlayerState: () => {},
      emit: () => {},
      sendDm: () => {},
      sendMain: () => {},
      addKill: () => {},
      addProtect: () => {},
      dmChannelId: () => 'stub-dm' as ChannelId,
      mainChannelId: 'stub-main' as ChannelId,
      nextRandomInt: () => 0,
    };
    expect(stackedAB.ammo).toBe(2);
    stackedAB.onDayStart(stubCtx);
    expect(calls).toEqual(['A', 'B']);

    calls.length = 0;
    const stackedABC = resolveRole([compA, compB, compC]);
    stackedABC.onDayStart(stubCtx);
    expect(calls).toEqual(['C-only']);
  });
});

describe('Mods: mason, miller, 2shot, bp, inno', () => {
  it('creates a shared Mason group channel and Mafia faction channel on game start', () => {
    const { effects } = setupGame([
      {
        playerId: pid('p1'),
        factionId: fid('town'),
        roleId: rid('vanilla'),
        modIds: [mid('mason')],
      },
      {
        playerId: pid('p2'),
        factionId: fid('town'),
        roleId: rid('vanilla'),
        modIds: [mid('mason')],
      },
      { playerId: pid('p3'), factionId: fid('mafia'), roleId: rid('godfather') },
      { playerId: pid('p4'), factionId: fid('town'), roleId: rid('vanilla') },
    ]);

    const groupCreates = effects.filter(
      (e): e is Extract<GameEffect, { type: 'channel.create' }> =>
        e.type === 'channel.create' && e.kind === 'group',
    );
    expect(groupCreates.map((g) => g.channelId)).toEqual(
      expect.arrayContaining([
        'game:test-game:group:role:mason',
        'game:test-game:group:faction:mafia',
      ]),
    );

    const masonAdds = effects.filter(
      (e): e is Extract<GameEffect, { type: 'channel.addMember' }> =>
        e.type === 'channel.addMember' && e.channelId === 'game:test-game:group:role:mason',
    );
    expect(masonAdds.map((a) => a.playerId)).toEqual([pid('p1'), pid('p2')]);
  });

  it('scans vanilla+miller as SCUM and godfather (inno) as INNOCENT', () => {
    const { state } = setupGame([
      { playerId: pid('cop'), factionId: fid('town'), roleId: rid('cop') },
      {
        playerId: pid('miller'),
        factionId: fid('town'),
        roleId: rid('vanilla'),
        modIds: [mid('miller')],
      },
      { playerId: pid('gf'), factionId: fid('mafia'), roleId: rid('godfather') },
      { playerId: pid('t1'), factionId: fid('town'), roleId: rid('vanilla') },
    ]);

    // End day 1 with no lynch -> Night 1: cop scans miller
    const n1 = runSteps(state, [
      { type: 'phase.timeout', timestampMs: 200 },
      { type: 'night.action', actorId: pid('cop'), targetIds: [pid('miller')], timestampMs: 201 },
    ]);
    expect(dmTextsFor(n1.lastEffects, pid('cop'))).toContain('You scanned @miller as SCUM!');

    // End day 2 with no lynch -> Night 2: cop scans godfather
    const n2 = runSteps(n1.state, [
      { type: 'phase.timeout', timestampMs: 300 },
      { type: 'night.action', actorId: pid('cop'), targetIds: [pid('gf')], timestampMs: 301 },
    ]);
    expect(dmTextsFor(n2.lastEffects, pid('cop'))).toContain('You scanned @gf as INNOCENT!');
  });
});

describe('KillIntent & ProtectIntent resolution', () => {
  it('Doctor protects against Vigilante; Assassin ignores Doctor and Bulletproof', () => {
    const { state } = setupGame([
      {
        playerId: pid('vig'),
        factionId: fid('town'),
        roleId: rid('vigilante'),
        modIds: [mid('two-shot')],
      },
      { playerId: pid('doc'), factionId: fid('town'), roleId: rid('doctor') },
      { playerId: pid('assn'), factionId: fid('mafia'), roleId: rid('assassin') },
      {
        playerId: pid('bp'),
        factionId: fid('town'),
        roleId: rid('vanilla'),
        modIds: [mid('bulletproof')],
      },
      { playerId: pid('t1'), factionId: fid('town'), roleId: rid('vanilla') },
    ]);

    // Night 1: Vig shoots t1 (protected by Doc), Assassin skips
    const n1 = runSteps(state, [
      { type: 'phase.timeout', timestampMs: 200 },
      { type: 'night.action', actorId: pid('vig'), targetIds: [pid('t1')], timestampMs: 201 },
      { type: 'night.action', actorId: pid('doc'), targetIds: [pid('t1')], timestampMs: 202 },
      { type: 'night.none', actorId: pid('assn'), timestampMs: 203 },
    ]);
    expect(n1.state.players.find((p) => p.id === pid('t1'))?.alive).toBe(true);
    // 2shot vig still has 1 ammo left
    expect(n1.state.players.find((p) => p.id === pid('vig'))?.state.ammo).toBe(1);

    // Night 2: Vig shoots bp (immune), Assassin kills bp (unstoppable, even with Doc protect)
    const n2 = runSteps(n1.state, [
      { type: 'phase.timeout', timestampMs: 300 },
      { type: 'night.action', actorId: pid('vig'), targetIds: [pid('bp')], timestampMs: 301 },
      { type: 'night.action', actorId: pid('doc'), targetIds: [pid('bp')], timestampMs: 302 },
      { type: 'night.action', actorId: pid('assn'), targetIds: [pid('bp')], timestampMs: 303 },
    ]);
    expect(n2.state.players.find((p) => p.id === pid('bp'))?.alive).toBe(false);
  });

  it('Bodyguard dies in place of guarded target; Poisoner kills after 1 night delay', () => {
    const { state } = setupGame([
      { playerId: pid('bg'), factionId: fid('town'), roleId: rid('bodyguard') },
      { playerId: pid('sk'), factionId: fid('independent'), roleId: rid('serial-killer') },
      { playerId: pid('pois'), factionId: fid('mafia'), roleId: rid('poisoner') },
      { playerId: pid('t1'), factionId: fid('town'), roleId: rid('vanilla') },
      { playerId: pid('t2'), factionId: fid('town'), roleId: rid('vanilla') },
    ]);

    // Night 1: SK attacks t1, BG guards t1 -> BG dies, t1 lives. Poisoner poisons t2 -> t2 still alive N1.
    const n1 = runSteps(state, [
      { type: 'phase.timeout', timestampMs: 200 },
      { type: 'night.action', actorId: pid('bg'), targetIds: [pid('t1')], timestampMs: 201 },
      { type: 'night.action', actorId: pid('sk'), targetIds: [pid('t1')], timestampMs: 202 },
      { type: 'night.action', actorId: pid('pois'), targetIds: [pid('t2')], timestampMs: 203 },
    ]);
    expect(n1.state.players.find((p) => p.id === pid('bg'))?.alive).toBe(false);
    expect(n1.state.players.find((p) => p.id === pid('t1'))?.alive).toBe(true);
    expect(n1.state.players.find((p) => p.id === pid('t2'))?.alive).toBe(true);

    // Night 2: Poisoner has 0 ammo; SK kills t1; delayed poison kills t2!
    const n2 = runSteps(n1.state, [
      { type: 'phase.timeout', timestampMs: 300 },
      { type: 'night.action', actorId: pid('sk'), targetIds: [pid('t1')], timestampMs: 301 },
    ]);
    expect(n2.state.players.find((p) => p.id === pid('t2'))?.alive).toBe(false);
    expect(n2.state.players.find((p) => p.id === pid('t1'))?.alive).toBe(false);
  });

  it('Bomb kills the hammering voter when lynched', () => {
    const { state } = setupGame([
      { playerId: pid('bomb'), factionId: fid('town'), roleId: rid('bomb') },
      { playerId: pid('m1'), factionId: fid('mafia'), roleId: rid('vanilla') },
      { playerId: pid('t1'), factionId: fid('town'), roleId: rid('vanilla') },
    ]);

    // 3 alive -> 2 to lynch. t1 votes bomb, m1 hammers bomb -> both bomb and m1 die -> Town wins!
    const res = runSteps(state, [
      { type: 'vote.cast', voterId: pid('t1'), targetId: pid('bomb'), timestampMs: 200 },
      { type: 'vote.cast', voterId: pid('m1'), targetId: pid('bomb'), timestampMs: 201 },
    ]);
    expect(res.state.players.find((p) => p.id === pid('bomb'))?.alive).toBe(false);
    expect(res.state.players.find((p) => p.id === pid('m1'))?.alive).toBe(false);
    expect(res.state.phase).toBe('game-over');
    expect(res.state.winningFactionIds).toEqual([fid('town')]);
  });

  it('Bus Driver swaps targets and Roleblocker blocks Bus Driver in night-block-redirect', () => {
    const { state } = setupGame([
      { playerId: pid('cop'), factionId: fid('town'), roleId: rid('cop') },
      { playerId: pid('bus'), factionId: fid('town'), roleId: rid('bus-driver') },
      { playerId: pid('rb'), factionId: fid('mafia'), roleId: rid('roleblocker') },
      { playerId: pid('t1'), factionId: fid('town'), roleId: rid('vanilla') },
    ]);

    // Night 1: Bus swaps t1 & rb; Cop scans t1 -> actually scans rb (SCUM). RB takes no action.
    const n1 = runSteps(state, [
      { type: 'phase.timeout', timestampMs: 200 },
      {
        type: 'night.action',
        actorId: pid('bus'),
        targetIds: [pid('t1'), pid('rb')],
        timestampMs: 201,
      },
      { type: 'night.action', actorId: pid('cop'), targetIds: [pid('t1')], timestampMs: 202 },
      { type: 'night.none', actorId: pid('rb'), timestampMs: 203 },
    ]);
    expect(dmTextsFor(n1.lastEffects, pid('cop'))).toContain('You scanned @rb as SCUM!');

    // Night 2: RB blocks Bus; Bus tries to swap t1 & rb; Cop scans t1 -> stays t1 (INNOCENT)!
    const n2 = runSteps(n1.state, [
      { type: 'phase.timeout', timestampMs: 300 },
      {
        type: 'night.action',
        actorId: pid('bus'),
        targetIds: [pid('t1'), pid('rb')],
        timestampMs: 301,
      },
      { type: 'night.action', actorId: pid('cop'), targetIds: [pid('t1')], timestampMs: 302 },
      { type: 'night.action', actorId: pid('rb'), targetIds: [pid('bus')], timestampMs: 303 },
    ]);
    expect(dmTextsFor(n2.lastEffects, pid('bus'))).toContain('You have been roleblocked!');
    expect(dmTextsFor(n2.lastEffects, pid('cop'))).toContain('You scanned @t1 as INNOCENT!');
  });
});
