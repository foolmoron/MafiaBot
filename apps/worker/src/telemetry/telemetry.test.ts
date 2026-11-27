import { createMemoryTelemetry } from '@mafiabot/platform-core';
import { describe, expect, it, vi } from 'vitest';
import { withTelemetry } from './index.js';
import { createSentryErrorReporter, parseSentryDsn } from './sentry.js';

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
    expect(telemetry.recordedMetrics.some((m) => m.name === 'http.request.error')).toBe(true);
  });

  it('parses valid Sentry DSNs and posts envelopes via fetch', async () => {
    const parsed = parseSentryDsn('https://abc123@o1.ingest.sentry.io/42');
    expect(parsed).toEqual({
      publicKey: 'abc123',
      envelopeUrl: 'https://o1.ingest.sentry.io/api/42/envelope/',
    });

    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response('', { status: 200 }));
    const reporter = createSentryErrorReporter({
      dsn: 'https://abc123@o1.ingest.sentry.io/42',
      environment: 'test',
      fetchImpl: fetchMock,
    });

    await reporter.captureException(new Error('test failure'), { tags: { route: '/test' } });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('https://o1.ingest.sentry.io/api/42/envelope/');
    expect(init?.method).toBe('POST');
  });
});
