import { describe, expect, it, vi } from 'vitest';
import { createDiscordChannelService, DiscordApiError, DiscordRateLimitError } from './index.js';

describe('createDiscordChannelService REST 429 & error handling', () => {
  it('retries on 429 with numeric Retry-After header and succeeds', async () => {
    const sleepCalls: number[] = [];
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response('Rate limited', {
          status: 429,
          headers: { 'Retry-After': '1.5' },
        }),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'ch-99' }), { status: 200 }));

    const service = createDiscordChannelService({
      botToken: 'bot-tok',
      guildId: 'g-1',
      fetchImpl: fetchMock,
      sleep: (ms) => {
        sleepCalls.push(ms);
        return Promise.resolve();
      },
    });

    const channelId = await service.createChannel({
      logicalId: 'mafia',
      kind: 'group',
      name: 'mafia-chat',
    });

    expect(channelId).toBe('ch-99');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sleepCalls).toEqual([1500]);
  });

  it('retries on 429 with HTTP-date Retry-After header using injected now()', async () => {
    const nowMs = Date.UTC(2026, 0, 1, 0, 0, 0);
    const retryDate = new Date(nowMs + 3000).toUTCString();
    const sleepCalls: number[] = [];
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response('', {
          status: 429,
          headers: { 'Retry-After': retryDate },
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    const service = createDiscordChannelService({
      botToken: 'bot-tok',
      fetchImpl: fetchMock,
      now: () => nowMs,
      sleep: (ms) => {
        sleepCalls.push(ms);
        return Promise.resolve();
      },
    });

    await service.sendMessage('ch-1', { content: 'hello' });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sleepCalls).toEqual([3000]);
  });

  it('prefers Discord JSON retry_after over Retry-After header and propagates global flag', async () => {
    const sleepCalls: number[] = [];
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            message: 'You are being rate limited.',
            retry_after: 0.25,
            global: false,
          }),
          {
            status: 429,
            headers: {
              'Content-Type': 'application/json',
              'Retry-After': '1',
              'X-RateLimit-Global': 'true',
            },
          },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            message: 'Global limit',
            retry_after: 0.4,
            global: true,
            code: 40001,
          }),
          { status: 429, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    const service = createDiscordChannelService({
      botToken: 'bot-tok',
      fetchImpl: fetchMock,
      maxRetries: 1,
      sleep: (ms) => {
        sleepCalls.push(ms);
        return Promise.resolve();
      },
    });

    await expect(service.sendMessage('ch-1', { content: 'hi' })).rejects.toMatchObject({
      name: 'DiscordRateLimitError',
      status: 429,
      method: 'POST',
      path: '/channels/ch-1/messages',
      retryAfterMs: 400,
      global: true,
      reason: 'retries_exhausted',
      code: 40001,
      discordMessage: 'Global limit',
    });

    expect(sleepCalls).toEqual([250]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('throws DiscordRateLimitError immediately without sleeping when retryAfterMs exceeds maxRetryAfterMs', async () => {
    const sleepMock = vi.fn<(ms: number) => Promise<void>>().mockResolvedValue(undefined);
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ message: 'Slow down', retry_after: 12 }), {
        status: 429,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const service = createDiscordChannelService({
      botToken: 'bot-tok',
      fetchImpl: fetchMock,
      maxRetries: 3,
      maxRetryAfterMs: 5000,
      sleep: sleepMock,
    });

    let caught: unknown;
    try {
      await service.removePermission('ch-1', 'u-1');
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(DiscordApiError);
    expect(caught).toBeInstanceOf(DiscordRateLimitError);
    expect(caught).toMatchObject({
      status: 429,
      retryAfterMs: 12000,
      global: false,
      reason: 'retry_after_exceeded',
      discordMessage: 'Slow down',
    });
    expect(sleepMock).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('does not retry when maxRetries is 0', async () => {
    const sleepMock = vi.fn<(ms: number) => Promise<void>>().mockResolvedValue(undefined);
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ retry_after: 0.1 }), {
        status: 429,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const service = createDiscordChannelService({
      botToken: 'bot-tok',
      fetchImpl: fetchMock,
      maxRetries: 0,
      sleep: sleepMock,
    });

    await expect(service.sendMessage('ch-1', { content: 'hi' })).rejects.toMatchObject({
      name: 'DiscordRateLimitError',
      reason: 'retries_exhausted',
      retryAfterMs: 100,
    });
    expect(sleepMock).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('throws DiscordApiError immediately on non-429 errors without retrying', async () => {
    const sleepMock = vi.fn<(ms: number) => Promise<void>>().mockResolvedValue(undefined);
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ code: 50013, message: 'Missing Permissions' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const service = createDiscordChannelService({
      botToken: 'bot-tok',
      fetchImpl: fetchMock,
      sleep: sleepMock,
    });

    let caught: unknown;
    try {
      await service.setPermission('ch-1', 'u-1', { read: true });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(DiscordApiError);
    expect(caught).not.toBeInstanceOf(DiscordRateLimitError);
    expect(caught).toMatchObject({
      status: 403,
      method: 'PUT',
      path: '/channels/ch-1/permissions/u-1',
      code: 50013,
      discordMessage: 'Missing Permissions',
    });
    expect(sleepMock).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
