import {
  createConsoleJsonLogger,
  createNoopErrorReporter,
  createSentryErrorReporter,
  createStructuredMetricsRecorder,
  type Telemetry,
} from '@mafiabot/telemetry';

export interface TelemetryEnv {
  readonly SENTRY_DSN?: string;
  readonly ENVIRONMENT?: string;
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

export async function withTelemetry(
  request: Request,
  env: TelemetryEnv,
  ctx: Pick<ExecutionContext, 'waitUntil'> | undefined,
  handler: (telemetry: Telemetry) => Promise<Response>,
  telemetryOverride?: Telemetry,
): Promise<Response> {
  const requestId = request.headers.get('cf-ray') ?? crypto.randomUUID();
  const telemetry = telemetryOverride ?? createWorkerTelemetry(env, requestId);
  const url = new URL(request.url);
  const startMs = performance.now();

  try {
    const response = await handler(telemetry);
    const durationMs = Math.round((performance.now() - startMs) * 100) / 100;

    telemetry.metrics.increment('http.request.count', 1, {
      method: request.method,
      path: url.pathname,
      status: response.status,
    });
    telemetry.metrics.timing('http.request.duration_ms', durationMs, {
      method: request.method,
      path: url.pathname,
      status: response.status,
    });

    if (response.status >= 500) {
      telemetry.metrics.increment('http.request.error', 1, {
        method: request.method,
        path: url.pathname,
        status: response.status,
      });
      telemetry.logger.error('http.request.server_error', {
        method: request.method,
        path: url.pathname,
        status: response.status,
        durationMs,
      });

      const reportPromise = telemetry.errors.captureMessage('http.request.server_error', {
        level: 'error',
        tags: {
          method: request.method,
          path: url.pathname,
          status: String(response.status),
        },
        extra: { requestId, durationMs },
      });
      if (ctx) {
        ctx.waitUntil(reportPromise);
      } else {
        await reportPromise;
      }
    } else {
      telemetry.logger.info('http.request', {
        method: request.method,
        path: url.pathname,
        status: response.status,
        durationMs,
      });
    }

    return response;
  } catch (error) {
    const durationMs = Math.round((performance.now() - startMs) * 100) / 100;
    telemetry.metrics.increment('http.request.count', 1, {
      method: request.method,
      path: url.pathname,
      status: 500,
    });
    telemetry.metrics.increment('http.request.error', 1, {
      method: request.method,
      path: url.pathname,
      status: 500,
    });
    telemetry.metrics.timing('http.request.duration_ms', durationMs, {
      method: request.method,
      path: url.pathname,
      status: 500,
    });
    telemetry.logger.error('http.request.unhandled_exception', {
      method: request.method,
      path: url.pathname,
      durationMs,
      error: error instanceof Error ? error.message : String(error),
    });

    const reportPromise = telemetry.errors.captureException(error, {
      tags: { method: request.method, path: url.pathname },
      extra: { requestId, durationMs },
    });
    if (ctx) {
      ctx.waitUntil(reportPromise);
    } else {
      await reportPromise;
    }

    return new Response('Internal Server Error', { status: 500 });
  }
}
