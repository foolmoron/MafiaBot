import { describe, expect, it, vi } from 'vitest';
import {
  createConsoleJsonLogger,
  createMemoryTelemetry,
  createNoopTelemetry,
  createStructuredMetricsRecorder,
} from './telemetry.js';

describe('telemetry', () => {
  it('records logs, errors, and metrics in memory telemetry', async () => {
    const telemetry = createMemoryTelemetry();
    const childLogger = telemetry.logger.child({ requestId: 'req-1' });

    childLogger.info('request.start', { path: '/health' });
    telemetry.metrics.increment('http.request.count', 1, { status: 200 });
    telemetry.metrics.timing('http.request.duration_ms', 12.5, { path: '/health' });
    await telemetry.errors.captureException(new Error('boom'), { tags: { route: '/test' } });

    expect(telemetry.logs).toEqual([
      {
        level: 'info',
        message: 'request.start',
        context: { requestId: 'req-1', path: '/health' },
      },
    ]);
    expect(telemetry.recordedMetrics).toEqual([
      { kind: 'counter', name: 'http.request.count', value: 1, tags: { status: 200 } },
      {
        kind: 'timing',
        name: 'http.request.duration_ms',
        value: 12.5,
        tags: { path: '/health' },
      },
    ]);
    expect(telemetry.capturedErrors).toHaveLength(1);
    expect(telemetry.capturedErrors[0]?.kind).toBe('exception');
  });

  it('emits structured JSON logs and metric events', () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    try {
      const logger = createConsoleJsonLogger({ service: 'mafiabot' });
      const metrics = createStructuredMetricsRecorder(logger);

      logger.error('something failed', { code: 'E_TEST' });
      metrics.timing('do.query.duration_ms', 4.2, { op: 'state' });

      expect(errorSpy).toHaveBeenCalledTimes(1);
      const parsedError: unknown = JSON.parse(String(errorSpy.mock.calls[0]?.[0]));
      expect(parsedError).toMatchObject({
        level: 'error',
        service: 'mafiabot',
        code: 'E_TEST',
      });

      expect(logSpy).toHaveBeenCalledTimes(1);
      const parsedMetric: unknown = JSON.parse(String(logSpy.mock.calls[0]?.[0]));
      expect(parsedMetric).toMatchObject({
        type: 'metric',
        metric: 'do.query.duration_ms',
        value: 4.2,
      });
    } finally {
      logSpy.mockRestore();
      errorSpy.mockRestore();
    }
  });

  it('provides safe no-op telemetry', async () => {
    const telemetry = createNoopTelemetry();
    telemetry.logger.info('ignored');
    telemetry.metrics.increment('ignored');
    await expect(telemetry.errors.captureMessage('ignored')).resolves.toBeUndefined();
  });

  it('handles circular log contexts without throwing', () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      const logger = createConsoleJsonLogger();
      const circular: Record<string, unknown> = {};
      circular['self'] = circular;
      logger.info('circular.event', { circular });

      expect(logSpy).toHaveBeenCalledTimes(1);
      const parsed: unknown = JSON.parse(String(logSpy.mock.calls[0]?.[0]));
      expect(parsed).toMatchObject({
        level: 'info',
        message: 'circular.event',
        serializationError: true,
      });
    } finally {
      logSpy.mockRestore();
    }
  });
});
