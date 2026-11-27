import {
  createConsoleJsonLogger,
  createNoopErrorReporter,
  createSentryErrorReporter,
  createStructuredMetricsRecorder,
  type Telemetry,
} from '@mafiabot/telemetry';
import type { Context, MiddlewareHandler } from 'hono';
import { HTTPException } from 'hono/http-exception';

export interface TelemetryEnv {
  readonly SENTRY_DSN?: string;
  readonly ENVIRONMENT?: string;
}

export interface TelemetryVariables {
  telemetry: Telemetry;
}

export function createWorkerTelemetry(env: TelemetryEnv, requestId?: string): Telemetry {
  const logger = createConsoleJsonLogger({
    service: 'mafiabot-worker',
    ...(env.ENVIRONMENT ? { env: env.ENVIRONMENT } : {}),
    ...(requestId ? { requestId } : {}),
  });
  const metrics = createStructuredMetricsRecorder(logger);
  const errors = env.SENTRY_DSN
    ? createSentryErrorReporter({
        dsn: env.SENTRY_DSN,
        ...(env.ENVIRONMENT ? { environment: env.ENVIRONMENT } : {}),
        logger,
      })
    : createNoopErrorReporter();

  return { logger, errors, metrics };
}

function getExecutionCtx(c: Context): Pick<ExecutionContext, 'waitUntil'> | undefined {
  try {
    return c.executionCtx;
  } catch {
    return undefined;
  }
}

export function telemetryMiddleware<
  E extends { Bindings: TelemetryEnv; Variables: TelemetryVariables },
>(telemetryOverride?: Telemetry): MiddlewareHandler<E> {
  return async (c, next) => {
    const requestId = c.req.header('cf-ray') ?? crypto.randomUUID();
    const telemetry = telemetryOverride ?? createWorkerTelemetry(c.env, requestId);
    c.set('telemetry', telemetry);

    const path = c.req.path;
    const method = c.req.method;
    const startMs = performance.now();

    await next();

    const durationMs = Math.round((performance.now() - startMs) * 100) / 100;
    const ctx = getExecutionCtx(c);
    const status = c.res.status;

    if (c.error && (!(c.error instanceof HTTPException) || status >= 500)) {
      telemetry.metrics.increment('http.request.count', 1, { method, path, status });
      telemetry.metrics.increment('http.request.error', 1, { method, path, status });
      telemetry.metrics.timing('http.request.duration_ms', durationMs, {
        method,
        path,
        status,
      });
      telemetry.logger.error('http.request.unhandled_exception', {
        method,
        path,
        status,
        durationMs,
        error: c.error instanceof Error ? c.error.message : String(c.error),
      });

      const reportPromise = telemetry.errors.captureException(c.error, {
        tags: { method, path, status: String(status) },
        extra: { requestId, durationMs },
      });
      if (ctx) {
        ctx.waitUntil(reportPromise);
      } else {
        await reportPromise;
      }
      return;
    }

    telemetry.metrics.increment('http.request.count', 1, { method, path, status });
    telemetry.metrics.timing('http.request.duration_ms', durationMs, { method, path, status });

    if (status >= 500) {
      telemetry.metrics.increment('http.request.error', 1, { method, path, status });
      telemetry.logger.error('http.request.server_error', { method, path, status, durationMs });

      const reportPromise = telemetry.errors.captureMessage('http.request.server_error', {
        level: 'error',
        tags: { method, path, status: String(status) },
        extra: { requestId, durationMs },
      });
      if (ctx) {
        ctx.waitUntil(reportPromise);
      } else {
        await reportPromise;
      }
    } else {
      telemetry.logger.info('http.request', { method, path, status, durationMs });
    }
  };
}
