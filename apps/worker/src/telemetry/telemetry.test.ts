import { createMemoryTelemetry } from '@mafiabot/telemetry';
import { describe, expect, it, vi } from 'vitest';
import { withTelemetry } from './index.js';

describe('worker telemetry', () => {
  it('records request count, timing, and logs for successful requests', async () => {
    const telemetry = createMemoryTelemetry();
    const res = await withTelemetry(
      new Request('https://example.com/health'),
      {},
      undefined,
      () => Promise.resolve(Response.json({ ok: true })),
      telemetry,
    );

    expect(res.status).toBe(200);
    expect(telemetry.recordedMetrics.some((m) => m.name === 'http.request.count')).toBe(true);
    expect(telemetry.recordedMetrics.some((m) => m.name === 'http.request.duration_ms')).toBe(true);
    expect(telemetry.logs.some((l) => l.message === 'http.request')).toBe(true);
    expect(telemetry.capturedErrors).toHaveLength(0);
  });

  it('reports returned 5xx responses to ErrorReporter via ctx.waitUntil', async () => {
    const telemetry = createMemoryTelemetry();
    const pending: Promise<unknown>[] = [];
    const ctx = {
      waitUntil: vi.fn((promise: Promise<unknown>) => {
        pending.push(promise);
      }),
    };

    const res = await withTelemetry(
      new Request('https://example.com/interactions/discord', { method: 'POST' }),
      {},
      ctx,
      () => Promise.resolve(new Response('misconfigured', { status: 500 })),
      telemetry,
    );
    await Promise.all(pending);

    expect(res.status).toBe(500);
    expect(ctx.waitUntil).toHaveBeenCalledTimes(1);
    expect(telemetry.capturedErrors).toHaveLength(1);
    expect(telemetry.capturedErrors[0]).toMatchObject({
      kind: 'message',
      message: 'http.request.server_error',
      context: {
        level: 'error',
        tags: { method: 'POST', path: '/interactions/discord', status: '500' },
      },
    });
    expect(telemetry.recordedMetrics.some((m) => m.name === 'http.request.error')).toBe(true);
  });

  it('captures 100% of unhandled exceptions and returns 500', async () => {
    const telemetry = createMemoryTelemetry();
    const res = await withTelemetry(
      new Request('https://example.com/boom'),
      {},
      undefined,
      () => Promise.reject(new Error('kaboom')),
      telemetry,
    );

    expect(res.status).toBe(500);
    expect(telemetry.capturedErrors).toHaveLength(1);
    expect(telemetry.capturedErrors[0]?.kind).toBe('exception');
    expect(telemetry.recordedMetrics.some((m) => m.name === 'http.request.error')).toBe(true);
  });
});
