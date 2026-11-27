import { describe, expect, it, vi } from 'vitest';
import { createSentryErrorReporter, parseSentryDsn } from './sentry.js';
import { createMemoryTelemetry } from './telemetry.js';

describe('sentry error reporter', () => {
  it('parses valid Sentry DSNs and rejects invalid ones', () => {
    expect(parseSentryDsn('https://abc123@o1.ingest.sentry.io/42')).toEqual({
      publicKey: 'abc123',
      envelopeUrl: 'https://o1.ingest.sentry.io/api/42/envelope/',
    });
    expect(parseSentryDsn('not-a-url')).toBeNull();
    expect(parseSentryDsn('https://o1.ingest.sentry.io/42')).toBeNull();
    expect(parseSentryDsn('ftp://abc123@o1.ingest.sentry.io/42')).toBeNull();
  });

  it('posts exception and message envelopes via fetch', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response('', { status: 200 }));
    const reporter = createSentryErrorReporter({
      dsn: 'https://abc123@o1.ingest.sentry.io/42',
      environment: 'test',
      fetchImpl: fetchMock,
    });

    await reporter.captureException(new Error('test failure'), { tags: { route: '/test' } });
    await reporter.captureMessage('server error', { level: 'error', tags: { status: '500' } });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('https://o1.ingest.sentry.io/api/42/envelope/');
    expect(init?.method).toBe('POST');
  });

  it('handles circular values, circular extra context, non-2xx, and transport errors without throwing', async () => {
    const telemetry = createMemoryTelemetry();
    const invalid = createSentryErrorReporter({ dsn: 'invalid', logger: telemetry.logger });
    await expect(invalid.captureMessage('ignored')).resolves.toBeUndefined();
    expect(telemetry.logs.some((l) => l.message === 'telemetry.sentry.invalid_dsn')).toBe(true);

    const okFetch = vi.fn<typeof fetch>().mockResolvedValue(new Response('', { status: 200 }));
    const valid = createSentryErrorReporter({
      dsn: 'https://abc123@o1.ingest.sentry.io/42',
      logger: telemetry.logger,
      fetchImpl: okFetch,
    });
    const circular: Record<string, unknown> = {};
    circular['self'] = circular;
    await expect(valid.captureException(circular)).resolves.toBeUndefined();
    expect(okFetch).toHaveBeenCalledTimes(1);

    // Circular extra context fails serialization safely without rejecting
    await expect(
      valid.captureMessage('circular extra', { extra: { circular } }),
    ).resolves.toBeUndefined();
    expect(telemetry.logs.some((l) => l.message === 'telemetry.sentry.transport_error')).toBe(true);

    // Non-2xx response logs rejected warning
    const rejectedFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('rate limited', { status: 429 }));
    const rejected = createSentryErrorReporter({
      dsn: 'https://abc123@o1.ingest.sentry.io/42',
      logger: telemetry.logger,
      fetchImpl: rejectedFetch,
    });
    await expect(rejected.captureMessage('rate-limited')).resolves.toBeUndefined();
    expect(
      telemetry.logs.some(
        (l) => l.message === 'telemetry.sentry.rejected' && l.context['status'] === 429,
      ),
    ).toBe(true);

    // Throwing fetch logs transport_error without rejecting
    const failingFetch = vi.fn<typeof fetch>().mockRejectedValue(new Error('network down'));
    const failing = createSentryErrorReporter({
      dsn: 'https://abc123@o1.ingest.sentry.io/42',
      logger: telemetry.logger,
      fetchImpl: failingFetch,
    });
    await expect(failing.captureMessage('offline')).resolves.toBeUndefined();
    expect(
      telemetry.logs.some(
        (l) =>
          l.message === 'telemetry.sentry.transport_error' && l.context['error'] === 'network down',
      ),
    ).toBe(true);
  });
});
