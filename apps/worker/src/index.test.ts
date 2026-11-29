import { runInDurableObject } from 'cloudflare:test';
import { env, exports } from 'cloudflare:workers';
import { defaultRegistry } from '@mafiabot/engine';
import { describe, expect, it } from 'vitest';

describe('worker integration (workerd + SQLite Durable Objects)', () => {
  it('responds ok on /health', async () => {
    const res = await exports.default.fetch('https://example.com/health');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it('returns 404 for unknown routes and removed /rooms/:id/state route', async () => {
    const unknownRes = await exports.default.fetch('https://example.com/unknown');
    expect(unknownRes.status).toBe(404);

    const stateRes = await exports.default.fetch('https://example.com/rooms/test-room/state');
    expect(stateRes.status).toBe(404);
  });

  it('returns 500 on /interactions/discord when DISCORD_PUBLIC_KEY is unset', async () => {
    const res = await exports.default.fetch('https://example.com/interactions/discord', {
      method: 'POST',
    });
    expect(res.status).toBe(500);
  });

  it('initializes and persists GameRoom state in SQLite via DO RPC', async () => {
    const stub = env.GAME_ROOM.get(env.GAME_ROOM.idFromName('test-room'));
    const persisted = await stub.getState();
    expect(persisted.phase).toBe('lobby');
    expect(persisted.id.length).toBeGreaterThan(0);

    const rows = await runInDurableObject(stub, (_instance, state) =>
      state.storage.sql.exec('SELECT state FROM room_state WHERE id = 1').toArray(),
    );
    expect(rows).toEqual([{ state: JSON.stringify(persisted) }]);
  });

  it('handles full Discord InputEvent command pipeline including game.start and info.*', async () => {
    const stub = env.GAME_ROOM.get(env.GAME_ROOM.idFromName('discord-ch-1'));

    const createRes = await stub.dispatchInput({
      type: 'game.create',
      platform: 'discord',
      channelId: 'discord-ch-1',
      userId: 'u-1',
      userName: 'Alice',
      timestampMs: 1000,
    });
    expect(createRes.handled).toBe(true);
    expect(createRes.reply).toContain('lobby');

    await stub.dispatchInput({
      type: 'player.join',
      platform: 'discord',
      channelId: 'discord-ch-1',
      userId: 'u-1',
      userName: 'Alice',
      timestampMs: 1001,
    });
    await stub.dispatchInput({
      type: 'player.join',
      platform: 'discord',
      channelId: 'discord-ch-1',
      userId: 'u-2',
      userName: 'Bob',
      timestampMs: 1002,
    });

    const playersRes = await stub.dispatchInput({
      type: 'info.players',
      platform: 'discord',
      channelId: 'discord-ch-1',
      userId: 'u-1',
      userName: 'Alice',
      timestampMs: 1003,
    });
    expect(playersRes.handled).toBe(true);
    expect(playersRes.reply).toContain('Alice');
    expect(playersRes.reply).toContain('Bob');

    const startRes = await stub.dispatchInput({
      type: 'game.start',
      platform: 'discord',
      channelId: 'discord-ch-1',
      userId: 'u-1',
      userName: 'Alice',
      timestampMs: 1004,
    });
    expect(startRes.handled).toBe(true);
    expect(startRes.state.phase).not.toBe('lobby');
    for (const p of startRes.state.players) {
      expect(defaultRegistry.roles[p.roleId]).toBeDefined();
    }

    const roleRes = await stub.dispatchInput({
      type: 'info.role',
      platform: 'discord',
      channelId: 'discord-ch-1',
      userId: 'u-1',
      userName: 'Alice',
      timestampMs: 1005,
    });
    expect(roleRes.handled).toBe(true);
    expect(roleRes.ephemeral).toBe(true);
    expect(roleRes.reply).toContain('Your role:');
  });

  it('rejects corrupted persisted room_state payloads instead of overwriting them', async () => {
    const stub = env.GAME_ROOM.get(env.GAME_ROOM.idFromName('corrupt-room'));
    await runInDurableObject(stub, (instance, state) => {
      const invalidPayload = JSON.stringify({ id: 'bad-id', phase: 'invalid-phase' });
      state.storage.sql.exec(
        'INSERT OR REPLACE INTO room_state (id, state) VALUES (1, ?)',
        invalidPayload,
      );
      expect(() => instance.getState()).toThrow(
        'Invalid persisted room_state payload in GameRoom storage',
      );
      const rows = state.storage.sql.exec('SELECT state FROM room_state WHERE id = 1').toArray();
      expect(rows).toEqual([{ state: invalidPayload }]);
    });
  });

  it('rejects malformed persisted room_state JSON instead of overwriting it', async () => {
    const stub = env.GAME_ROOM.get(env.GAME_ROOM.idFromName('corrupt-json-room'));
    await runInDurableObject(stub, (instance, state) => {
      state.storage.sql.exec('INSERT OR REPLACE INTO room_state (id, state) VALUES (1, ?)', '{bad');
      expect(() => instance.getState()).toThrow(
        'Invalid persisted room_state JSON in GameRoom storage',
      );
      const rows = state.storage.sql.exec('SELECT state FROM room_state WHERE id = 1').toArray();
      expect(rows).toEqual([{ state: '{bad' }]);
    });
  });
});
