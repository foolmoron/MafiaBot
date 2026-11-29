import { exports } from 'cloudflare:workers';
import { defaultRegistry } from '@mafiabot/engine';
import {
  createRoomResponseSchema,
  serverMessageSchema,
  type ServerMessage,
} from '@mafiabot/platform-core';
import { describe, expect, it } from 'vitest';

function createMessageQueue(ws: WebSocket): {
  next: (predicate?: (msg: ServerMessage) => boolean) => Promise<ServerMessage>;
} {
  const buffered: ServerMessage[] = [];
  const waiters: Array<{
    predicate?: (msg: ServerMessage) => boolean;
    resolve: (msg: ServerMessage) => void;
  }> = [];

  ws.addEventListener('message', (event) => {
    if (typeof event.data !== 'string') {
      return;
    }
    const parsed = serverMessageSchema.parse(JSON.parse(event.data));
    const idx = waiters.findIndex((w) => !w.predicate || w.predicate(parsed));
    if (idx >= 0) {
      const [waiter] = waiters.splice(idx, 1);
      waiter?.resolve(parsed);
    } else {
      buffered.push(parsed);
    }
  });

  return {
    next(predicate?: (msg: ServerMessage) => boolean): Promise<ServerMessage> {
      const idx = buffered.findIndex((m) => !predicate || predicate(m));
      if (idx >= 0) {
        const [msg] = buffered.splice(idx, 1);
        if (msg) {
          return Promise.resolve(msg);
        }
      }
      return new Promise((resolve) => {
        waiters.push({ ...(predicate ? { predicate } : {}), resolve });
      });
    },
  };
}

async function connectClient(roomId: string, token: string, name: string) {
  const res = await exports.default.fetch(`https://example.com/ws/${roomId}`, {
    headers: { Upgrade: 'websocket' },
  });
  expect(res.status).toBe(101);
  const ws = res.webSocket;
  if (!ws) {
    throw new Error('Expected WebSocket on 101 response');
  }
  ws.accept();
  const queue = createMessageQueue(ws);
  ws.send(JSON.stringify({ type: 'auth', token, name }));
  const snapshot = await queue.next((m) => m.type === 'room.snapshot');
  return { ws, queue, snapshot };
}

async function closeSocket(ws: WebSocket): Promise<void> {
  if (ws.readyState === WebSocket.CLOSED) {
    return;
  }
  await new Promise<void>((resolve) => {
    const done = () => {
      resolve();
    };
    ws.addEventListener('close', done, { once: true });
    ws.close(1000, 'test done');
    setTimeout(done, 100);
  });
}

describe('GameRoom WebSocket protocol', () => {
  it('creates a 4-char room shortcode via POST /rooms', async () => {
    const res = await exports.default.fetch('https://example.com/rooms', { method: 'POST' });
    expect(res.status).toBe(201);
    const body = createRoomResponseSchema.parse(await res.json());
    expect(body.roomId).toMatch(/^[A-Z2-9]{4}$/);
  });

  it('isolates session tokens, aligns engine channels/DMs, assigns valid roles, and persists chat across reconnects', async () => {
    const roomId = 'WST1';
    const alice = await connectClient(roomId, 'secret-tok-alice', 'Alice');
    const bob = await connectClient(roomId, 'secret-tok-bob', 'Bob');

    if (alice.snapshot.type !== 'room.snapshot' || bob.snapshot.type !== 'room.snapshot') {
      throw new Error('Expected initial room snapshots');
    }

    const aliceId = alice.snapshot.self.id;
    const bobId = bob.snapshot.self.id;

    // Session tokens must never leak as public playerIds or channel IDs
    expect(aliceId).not.toBe('secret-tok-alice');
    expect(bobId).not.toBe('secret-tok-bob');
    expect(aliceId).not.toBe(bobId);

    // Alice sends a chat message in main
    alice.ws.send(JSON.stringify({ type: 'chat.send', channelId: 'main', text: 'Hi, you there?' }));
    const bobMsg = await bob.queue.next(
      (m) => m.type === 'chat.message' && m.message.text === 'Hi, you there?',
    );
    expect(bobMsg.type).toBe('chat.message');
    if (bobMsg.type === 'chat.message') {
      expect(bobMsg.message.senderId).toBe(aliceId);
      expect(bobMsg.message.senderId).not.toContain('secret-tok');
    }

    // Both join (Alice via structured command, Bob via slash command) and start the game
    alice.ws.send(
      JSON.stringify({ type: 'command', channelId: 'main', command: { type: 'player.join' } }),
    );
    bob.ws.send(JSON.stringify({ type: 'chat.send', channelId: 'main', text: '/join' }));
    await alice.queue.next((m) => m.type === 'room.state' && m.game.players.length === 2);

    alice.ws.send(
      JSON.stringify({ type: 'command', channelId: 'main', command: { type: 'game.start' } }),
    );

    // Engine emits Day 1 directly into 'main' and role-card DM directly into each player's DM channel
    const aliceRoleDm = await alice.queue.next(
      (m) =>
        m.type === 'chat.message' &&
        m.message.channelId === `dm:${aliceId}` &&
        m.message.text.includes('Your Role:'),
    );
    expect(aliceRoleDm.type).toBe('chat.message');

    const aliceStarted = await alice.queue.next(
      (m) => m.type === 'room.state' && m.game.phase !== 'lobby',
    );
    const bobStarted = await bob.queue.next(
      (m) => m.type === 'room.state' && m.game.phase !== 'lobby',
    );

    expect(aliceStarted.type).toBe('room.state');
    expect(bobStarted.type).toBe('room.state');
    if (aliceStarted.type === 'room.state' && bobStarted.type === 'room.state') {
      expect(aliceStarted.self.roleId).toBeDefined();
      expect(bobStarted.self.roleId).toBeDefined();
      // Assigned roles must exist in defaultRegistry
      expect(defaultRegistry.roles[aliceStarted.self.roleId ?? '']).toBeDefined();
      expect(defaultRegistry.roles[bobStarted.self.roleId ?? '']).toBeDefined();

      // Public player list must never expose roleId, factionId, or session tokens
      for (const p of aliceStarted.game.players) {
        expect('roleId' in p).toBe(false);
        expect('factionId' in p).toBe(false);
        expect(p.id).not.toContain('secret-tok');
      }

      // Only one 'main' channel exists (no duplicate mafia-... main channel)
      const mainChannels = aliceStarted.channels.filter((c) => c.kind === 'main');
      expect(mainChannels).toHaveLength(1);
      expect(mainChannels[0]?.id).toBe('main');

      // Alice sees her own DM and never Bob's
      expect(aliceStarted.channels.some((c) => c.id === `dm:${bobId}`)).toBe(false);
      expect(aliceStarted.channels.some((c) => c.id === `dm:${aliceId}`)).toBe(true);
    }

    // Alice cannot inject commands or bot replies into Bob's private DM channel
    alice.ws.send(JSON.stringify({ type: 'chat.send', channelId: `dm:${bobId}`, text: '/help' }));
    const forbiddenSlash = await alice.queue.next(
      (m) => m.type === 'error' && m.code === 'CHANNEL_FORBIDDEN',
    );
    expect(forbiddenSlash.type).toBe('error');

    alice.ws.send(
      JSON.stringify({
        type: 'command',
        channelId: `dm:${bobId}`,
        command: { type: 'info.players' },
      }),
    );
    const forbiddenCmd = await alice.queue.next(
      (m) => m.type === 'error' && m.code === 'CHANNEL_FORBIDDEN',
    );
    expect(forbiddenCmd.type).toBe('error');

    // Reconnect Alice with the same secret token and verify same public playerId & persisted history
    await closeSocket(alice.ws);
    const aliceReconnected = await connectClient(roomId, 'secret-tok-alice', 'Alice');
    expect(aliceReconnected.snapshot.type).toBe('room.snapshot');
    if (aliceReconnected.snapshot.type === 'room.snapshot') {
      expect(aliceReconnected.snapshot.self.id).toBe(aliceId);
      const mainMessages = aliceReconnected.snapshot.messages['main'] ?? [];
      expect(mainMessages.some((m) => m.text === 'Hi, you there?')).toBe(true);
      expect(mainMessages.some((m) => m.text.includes('Day 1'))).toBe(true);
      const dmMessages = aliceReconnected.snapshot.messages[`dm:${aliceId}`] ?? [];
      expect(dmMessages.some((m) => m.text.includes('Your Role:'))).toBe(true);
    }

    await closeSocket(aliceReconnected.ws);
    await closeSocket(bob.ws);
  });
});
