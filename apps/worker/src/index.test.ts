import { runInDurableObject } from 'cloudflare:test';
import { env, exports } from 'cloudflare:workers';
import { hasProp, isObj } from '@mafiabot/utils';
import { describe, expect, it } from 'vitest';

describe('worker integration (workerd + SQLite Durable Objects)', () => {
  it('responds ok on /health', async () => {
    const res = await exports.default.fetch('https://example.com/health');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it('returns 404 for unknown routes', async () => {
    const res = await exports.default.fetch('https://example.com/unknown');
    expect(res.status).toBe(404);
  });

  it('returns 500 on /interactions/discord when DISCORD_PUBLIC_KEY is unset', async () => {
    const res = await exports.default.fetch('https://example.com/interactions/discord', {
      method: 'POST',
    });
    expect(res.status).toBe(500);
  });

  it('routes /rooms/:id/state via GameRoom RPC and persists state in SQLite', async () => {
    const firstRes = await exports.default.fetch('https://example.com/rooms/test-room/state');
    expect(firstRes.status).toBe(200);
    const firstBody: unknown = await firstRes.json();
    if (
      !isObj(firstBody) ||
      !hasProp(firstBody, 'phase', 'string') ||
      !hasProp(firstBody, 'id', 'string')
    ) {
      throw new Error('Expected room state object with string id and phase');
    }
    expect(firstBody.phase).toBe('lobby');
    expect(firstBody.id.length).toBeGreaterThan(0);

    // Verify row is actually persisted in SQLite storage and returned via typed RPC
    const stub = env.GAME_ROOM.get(env.GAME_ROOM.idFromName('test-room'));
    const persisted = await stub.getState();
    expect(persisted).toEqual(firstBody);

    const rows = await runInDurableObject(stub, (_instance, state) =>
      state.storage.sql.exec('SELECT room_id, phase FROM room_state WHERE id = 1').toArray(),
    );
    expect(rows).toEqual([{ room_id: firstBody.id, phase: 'lobby' }]);
  });

  it('rejects corrupted persisted room_state rows instead of overwriting them', async () => {
    const stub = env.GAME_ROOM.get(env.GAME_ROOM.idFromName('corrupt-room'));
    await runInDurableObject(stub, (instance, state) => {
      state.storage.sql.exec(
        "INSERT OR REPLACE INTO room_state (id, room_id, phase) VALUES (1, 'bad-id', 'invalid-phase')",
      );
      expect(() => instance.getState()).toThrow(
        'Invalid persisted room_state row in GameRoom storage',
      );
      const rows = state.storage.sql
        .exec('SELECT room_id, phase FROM room_state WHERE id = 1')
        .toArray();
      expect(rows).toEqual([{ room_id: 'bad-id', phase: 'invalid-phase' }]);
    });
  });
});
