import { createMemoryTelemetry } from '@mafiabot/telemetry';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { describe, expect, it, vi } from 'vitest';
import { telemetryMiddleware, type TelemetryEnv, type TelemetryVariables } from './index.js';

function createTestApp(telemetry: ReturnType<typeof createMemoryTelemetry>) {
  const app = new Hono<{ Bindings: TelemetryEnv; Variables: TelemetryVariables }>();
  app.use('*', telemetryMiddleware(telemetry));
  app.get('/health', (c) => c.json({ ok: true }));
  app.post('/interactions/discord', (c) => c.text('misconfigured', 500));
  app.get('/unauthorized', () => {
    throw new HTTPException(401, { message: 'Unauthorized' });
  });
  app.get('/boom', () => {
    throw new Error('kaboom');
  });
  return app;
}

describe('worker telemetry', () => {
  it('records request count, timing, and logs for successful requests', async () => {
    const telemetry = createMemoryTelemetry();
    const app = createTestApp(telemetry);
    const res = await app.fetch(new Request('https://example.com/health'), {});

    expect(res.status).toBe(200);
    expect(telemetry.recordedMetrics.some((m) => m.name === 'http.request.count')).toBe(true);
    expect(telemetry.recordedMetrics.some((m) => m.name === 'http.request.duration_ms')).toBe(true);
    expect(telemetry.logs.some((l) => l.message === 'http.request')).toBe(true);
    expect(telemetry.capturedErrors).toHaveLength(0);
  });

  it('reports returned 5xx responses to ErrorReporter via ctx.waitUntil', async () => {
    const telemetry = createMemoryTelemetry();
    const app = createTestApp(telemetry);
    const pending: Promise<unknown>[] = [];
    const waitUntil = vi.fn((promise: Promise<unknown>) => {
      pending.push(promise);
    });
    const ctx = {
      waitUntil,
      passThroughOnException: vi.fn(),
      props: {},
    };

    const res = await app.fetch(
      new Request('https://example.com/interactions/discord', { method: 'POST' }),
      {},
      ctx,
    );
    await Promise.all(pending);

    expect(res.status).toBe(500);
    expect(waitUntil).toHaveBeenCalledTimes(1);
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

  it('records 4xx HTTPException with its actual status without reporting an error', async () => {
    const telemetry = createMemoryTelemetry();
    const app = createTestApp(telemetry);
    const res = await app.fetch(new Request('https://example.com/unauthorized'), {});

    expect(res.status).toBe(401);
    expect(telemetry.capturedErrors).toHaveLength(0);
    expect(telemetry.recordedMetrics.some((m) => m.name === 'http.request.error')).toBe(false);
    expect(
      telemetry.recordedMetrics.some(
        (m) => m.name === 'http.request.count' && m.tags?.status === 401,
      ),
    ).toBe(true);
  });

  it('captures 100% of unhandled exceptions and returns 500', async () => {
    const telemetry = createMemoryTelemetry();
    const app = createTestApp(telemetry);
    const res = await app.fetch(new Request('https://example.com/boom'), {});

    expect(res.status).toBe(500);
    expect(telemetry.capturedErrors).toHaveLength(1);
    expect(telemetry.capturedErrors[0]?.kind).toBe('exception');
    expect(telemetry.recordedMetrics.some((m) => m.name === 'http.request.error')).toBe(true);
  });
});
