import { exports } from 'cloudflare:workers';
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

  it('routes /rooms/:id/state to the GameRoom SQLite Durable Object', async () => {
    const res = await exports.default.fetch('https://example.com/rooms/test-room/state');
    expect(res.status).toBe(200);
    const body: unknown = await res.json();
    expect(isObj(body)).toBe(true);
    if (isObj(body) && hasProp(body, 'phase', 'string') && hasProp(body, 'id', 'string')) {
      expect(body.phase).toBe('lobby');
      expect(body.id.length).toBeGreaterThan(0);
    } else {
      throw new Error('Expected room state object with string id and phase');
    }
  });
});
