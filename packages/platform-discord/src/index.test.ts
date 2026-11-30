import { describe, expect, it, vi } from 'vitest';
import type { FeedbackSubmission, InputEvent } from '@mafiabot/platform-core';
import {
  createDiscordAdapter,
  createDiscordChannelService,
  createDiscordRenderer,
  MAFIA_COMMAND_DEFINITION,
} from './index.js';

function bytesToHex(bytes: Uint8Array): string {
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function createSignedRequest(
  body: unknown,
  timestamp = '1700000000',
): Promise<{ request: Request; publicKeyHex: string }> {
  const keyPair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const publicKeyRaw = new Uint8Array(await crypto.subtle.exportKey('raw', keyPair.publicKey));
  const rawBody = JSON.stringify(body);
  const signatureRaw = new Uint8Array(
    await crypto.subtle.sign(
      { name: 'Ed25519' },
      keyPair.privateKey,
      new TextEncoder().encode(`${timestamp}${rawBody}`),
    ),
  );

  const request = new Request('https://example.com/interactions/discord', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Signature-Ed25519': bytesToHex(signatureRaw),
      'X-Signature-Timestamp': timestamp,
    },
    body: rawBody,
  });

  return { request, publicKeyHex: bytesToHex(publicKeyRaw) };
}

describe('createDiscordAdapter', () => {
  it('rejects non-POST requests with 405', async () => {
    const adapter = createDiscordAdapter({ publicKey: '00' });
    const res = await adapter.handleIncoming(
      new Request('https://example.com', { method: 'GET' }),
      async () => {},
    );
    expect(res.status).toBe(405);
  });

  it('rejects invalid signatures with 401', async () => {
    const adapter = createDiscordAdapter({ publicKey: '00'.repeat(32) });
    const res = await adapter.handleIncoming(
      new Request('https://example.com', {
        method: 'POST',
        headers: {
          'X-Signature-Ed25519': '00'.repeat(64),
          'X-Signature-Timestamp': '1700000000',
        },
        body: JSON.stringify({ type: 1 }),
      }),
      async () => {},
    );
    expect(res.status).toBe(401);
  });

  it('responds to signed Discord PING with PONG', async () => {
    const { request, publicKeyHex } = await createSignedRequest({ type: 1 });
    const adapter = createDiscordAdapter({ publicKey: publicKeyHex });
    const res = await adapter.handleIncoming(request, async () => {});
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ type: 1 });
  });

  it('parses /mafia vote with required @player USER option into InputEvent', async () => {
    const voteSub = MAFIA_COMMAND_DEFINITION.options.find((o) => o.name === 'vote');
    expect(voteSub?.options?.[0]).toMatchObject({ name: 'player', type: 6, required: true });

    const { request, publicKeyHex } = await createSignedRequest({
      type: 2,
      channel_id: 'ch-123',
      member: { user: { id: 'u-1', username: 'alice', global_name: 'Alice' } },
      data: {
        name: 'mafia',
        options: [
          {
            name: 'vote',
            type: 1,
            options: [{ name: 'player', type: 6, value: 'u-2' }],
          },
        ],
      },
    });

    const dispatched: InputEvent[] = [];
    const adapter = createDiscordAdapter({ publicKey: publicKeyHex, now: () => 42000 });
    const res = await adapter.handleIncoming(request, (event) => {
      dispatched.push(event);
      return Promise.resolve({ reply: 'Vote recorded!' });
    });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ type: 4, data: { content: 'Vote recorded!' } });
    expect(dispatched).toEqual([
      {
        type: 'vote.cast',
        platform: 'discord',
        channelId: 'ch-123',
        userId: 'u-1',
        userName: 'Alice',
        targetId: 'u-2',
        timestampMs: 42000,
      },
    ]);
  });

  it('dispatches /mafia feedback with version and resolved screenshot attachment', async () => {
    const { request, publicKeyHex } = await createSignedRequest({
      type: 2,
      guild_id: 'g-1',
      channel_id: 'ch-123',
      member: { user: { id: 'u-1', username: 'alice', global_name: 'Alice' } },
      data: {
        name: 'mafia',
        options: [
          {
            name: 'feedback',
            type: 1,
            options: [
              { name: 'description', type: 3, value: 'Vote counter stuck' },
              { name: 'screenshot', type: 11, value: 'att-1' },
            ],
          },
        ],
        resolved: {
          attachments: {
            'att-1': {
              id: 'att-1',
              filename: 'vote.png',
              content_type: 'image/png',
              size: 512,
              url: 'https://cdn.discordapp.com/vote.png',
            },
          },
        },
      },
    });

    const dispatched: InputEvent[] = [];
    const adapter = createDiscordAdapter({
      publicKey: publicKeyHex,
      now: () => 55_000,
      version: 'sha-feed',
    });
    const res = await adapter.handleIncoming(request, (event) => {
      dispatched.push(event);
      return Promise.resolve({ reply: 'Feedback received!', ephemeral: true });
    });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      type: 4,
      data: { content: 'Feedback received!', flags: 64 },
    });
    expect(dispatched).toHaveLength(1);
    expect(dispatched[0]).toMatchObject({
      type: 'feedback.submit',
      platform: 'discord',
      channelId: 'ch-123',
      description: 'Vote counter stuck',
      version: 'sha-feed',
      screenshot: {
        filename: 'vote.png',
        contentType: 'image/png',
        url: 'https://cdn.discordapp.com/vote.png',
        sizeBytes: 512,
      },
    });
  });

  it('implements adapter.feedback tool with collectFeedback and submitFeedback', async () => {
    const baseSubmission: FeedbackSubmission = {
      description: '  Game stalled in lobby  ',
      screenshot: null,
      version: '  ',
      context: {
        platform: 'discord',
        channelId: 'ch-1',
        timestampMs: 1000,
      },
    };

    const customHandler = vi.fn().mockResolvedValue({
      accepted: true,
      ticketId: 'ME-123',
      ticketUrl: 'https://linear.app/foolmoron/issue/ME-123',
      message: 'Created ticket ME-123',
    });
    const adapterWithHandler = createDiscordAdapter({
      publicKey: '00',
      version: 'commit-1',
      submitFeedback: customHandler,
    });

    const collected = await adapterWithHandler.feedback.collectFeedback(baseSubmission);
    expect(collected.description).toBe('Game stalled in lobby');
    expect(collected.version).toBe('commit-1');

    const receiptFromHandler = await adapterWithHandler.feedback.submitFeedback(baseSubmission);
    expect(receiptFromHandler.ticketId).toBe('ME-123');
    expect(customHandler).toHaveBeenCalledWith(collected);

    await expect(
      adapterWithHandler.feedback.collectFeedback({
        ...baseSubmission,
        description: '   ',
      }),
    ).rejects.toThrow('Feedback description must not be empty');

    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          accepted: true,
          ticketId: 'ME-456',
          message: 'Created via endpoint',
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    const adapterWithEndpoint = createDiscordAdapter({
      publicKey: '00',
      version: 'commit-2',
      feedbackEndpointUrl: 'https://worker.example.com/feedback',
      fetchImpl: fetchMock,
    });

    const receiptFromEndpoint = await adapterWithEndpoint.feedback.submitFeedback(baseSubmission);
    expect(receiptFromEndpoint).toEqual({
      accepted: true,
      ticketId: 'ME-456',
      message: 'Created via endpoint',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const adapterWithoutTransport = createDiscordAdapter({ publicKey: '00' });
    await expect(adapterWithoutTransport.feedback.submitFeedback(baseSubmission)).rejects.toThrow(
      'Discord feedback submission requires submitFeedback handler or feedbackEndpointUrl',
    );
  });
});

describe('createDiscordRenderer', () => {
  it('renders semantic building blocks to Discord Markdown', () => {
    const renderer = createDiscordRenderer();
    const out = renderer.render([
      { type: 'heading', level: 2, text: 'Day 1' },
      {
        type: 'paragraph',
        inlines: [
          { type: 'mention', playerId: 'u-1' },
          { type: 'text', text: ' voted for ' },
          { type: 'bold', text: 'Bob' },
        ],
      },
      { type: 'divider' },
    ]);
    expect(out.content).toBe('## Day 1\n<@u-1> voted for **Bob**\n---');
  });
});

describe('createDiscordChannelService', () => {
  it('sends permission overwrites mapping read -> VIEW_CHANNEL and write -> SEND_MESSAGES', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 204 }));
    const service = createDiscordChannelService({
      botToken: 'test-token',
      guildId: 'g-1',
      fetchImpl: fetchMock,
    });

    await service.setPermission('ch-1', 'u-1', { read: true, write: false });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('https://discord.com/api/v10/channels/ch-1/permissions/u-1');
    expect(init?.method).toBe('PUT');
    expect(JSON.parse(typeof init?.body === 'string' ? init.body : '')).toEqual({
      type: 1,
      allow: (1n << 10n).toString(),
      deny: (1n << 11n).toString(),
    });
  });
});
