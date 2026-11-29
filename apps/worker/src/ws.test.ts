import { exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import type { ServerMessage } from './ws-protocol.js';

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
    const parsed = JSON.parse(event.data) as ServerMessage;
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
    const body = await res.json<{ roomId: string }>();
    expect(body.roomId).toMatch(/^[A-Z2-9]{4}$/);
  });

  it('persists chat messages across reconnects and isolates private roles/DMs', async () => {
    const roomId = 'WST1';
    const alice = await connectClient(roomId, 'tok-alice', 'Alice');
    const bob = await connectClient(roomId, 'tok-bob', 'Bob');

    // Alice sends a chat message in main
    alice.ws.send(JSON.stringify({ type: 'chat.send', channelId: 'main', text: 'Hi, you there?' }));
    const bobMsg = await bob.queue.next(
      (m) => m.type === 'chat.message' && m.message.text === 'Hi, you there?',
    );
    expect(bobMsg.type).toBe('chat.message');

    // Both join and start the game
    alice.ws.send(JSON.stringify({ type: 'chat.send', channelId: 'main', text: '/join' }));
    bob.ws.send(JSON.stringify({ type: 'chat.send', channelId: 'main', text: '/join' }));
    await alice.queue.next((m) => m.type === 'room.state' && m.game.players.length === 2);

    alice.ws.send(JSON.stringify({ type: 'chat.send', channelId: 'main', text: '/start' }));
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
      // Public player list must never expose roleId or factionId
      for (const p of aliceStarted.game.players) {
        expect('roleId' in p).toBe(false);
        expect('factionId' in p).toBe(false);
      }
      // Alice cannot see Bob's DM channel
      expect(aliceStarted.channels.some((c) => c.id === 'dm:tok-bob')).toBe(false);
      expect(aliceStarted.channels.some((c) => c.id === 'dm:tok-alice')).toBe(true);
    }

    // Reconnect Alice and verify persisted main chat history is restored
    await closeSocket(alice.ws);
    const aliceReconnected = await connectClient(roomId, 'tok-alice', 'Alice');
    expect(aliceReconnected.snapshot.type).toBe('room.snapshot');
    if (aliceReconnected.snapshot.type === 'room.snapshot') {
      const mainMessages = aliceReconnected.snapshot.messages['main'] ?? [];
      expect(mainMessages.some((m) => m.text === 'Hi, you there?')).toBe(true);
    }

    await closeSocket(aliceReconnected.ws);
    await closeSocket(bob.ws);
  });
});
