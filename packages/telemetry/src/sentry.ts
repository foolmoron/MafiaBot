import type { ErrorContext, ErrorReporter, Logger } from './telemetry.js';

export interface SentryConfig {
  readonly dsn: string;
  readonly environment?: string;
  readonly release?: string;
  readonly logger?: Logger;
  readonly fetchImpl?: typeof fetch;
}

export interface ParsedDsn {
  readonly publicKey: string;
  readonly envelopeUrl: string;
}

export function parseSentryDsn(dsn: string): ParsedDsn | null {
  try {
    const url = new URL(dsn);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
      return null;
    }
    const publicKey = url.username;
    const pathSegments = url.pathname.split('/').filter(Boolean);
    const projectId = pathSegments.at(-1);
    if (!publicKey || !projectId) {
      return null;
    }
    const basePath = pathSegments.slice(0, -1).join('/');
    const prefix = basePath ? `/${basePath}` : '';
    return {
      publicKey,
      envelopeUrl: `${url.protocol}//${url.host}${prefix}/api/${projectId}/envelope/`,
    };
  } catch {
    return null;
  }
}

function generateEventId(): string {
  return crypto.randomUUID().replaceAll('-', '');
}

function formatError(error: unknown): {
  readonly type: string;
  readonly value: string;
  readonly stack?: string;
} {
  if (error instanceof Error) {
    return {
      type: error.name || 'Error',
      value: error.message,
      ...(error.stack ? { stack: error.stack } : {}),
    };
  }
  let value: string;
  if (typeof error === 'string') {
    value = error;
  } else {
    try {
      const serialized = JSON.stringify(error) as string | undefined;
      value = serialized ?? String(error);
    } catch {
      value = String(error);
    }
  }
  return {
    type: 'NonErrorThrown',
    value,
  };
}

export function createSentryErrorReporter(config: SentryConfig): ErrorReporter {
  const parsed = parseSentryDsn(config.dsn);
  if (!parsed) {
    config.logger?.warn('telemetry.sentry.invalid_dsn');
    return {
      captureException: () => Promise.resolve(),
      captureMessage: () => Promise.resolve(),
    };
  }

  const fetchFn = config.fetchImpl ?? fetch;

  const sendEvent = async (payload: Record<string, unknown>): Promise<void> => {
    try {
      const eventId = generateEventId();
      const sentAt = new Date().toISOString();
      const header = JSON.stringify({
        event_id: eventId,
        sent_at: sentAt,
        dsn: config.dsn,
      });
      const itemHeader = JSON.stringify({ type: 'event' });
      const body = JSON.stringify({
        event_id: eventId,
        timestamp: Date.now() / 1000,
        platform: 'javascript',
        ...(config.environment ? { environment: config.environment } : {}),
        ...(config.release ? { release: config.release } : {}),
        ...payload,
      });

      const envelope = `${header}\n${itemHeader}\n${body}`;

      const response = await fetchFn(parsed.envelopeUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-sentry-envelope',
          'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${parsed.publicKey}, sentry_client=mafiabot/0.1`,
        },
        body: envelope,
      });
      if (!response.ok) {
        config.logger?.warn('telemetry.sentry.rejected', { status: response.status });
      }
      await response.body?.cancel();
    } catch (err) {
      config.logger?.warn('telemetry.sentry.transport_error', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  };

  return {
    captureException: async (error: unknown, context?: ErrorContext): Promise<void> => {
      const formatted = formatError(error);
      await sendEvent({
        level: context?.level ?? 'error',
        exception: {
          values: [{ type: formatted.type, value: formatted.value }],
        },
        tags: context?.tags,
        extra: {
          ...context?.extra,
          ...(formatted.stack ? { stack: formatted.stack } : {}),
        },
      });
    },
    captureMessage: async (message: string, context?: ErrorContext): Promise<void> => {
      await sendEvent({
        level: context?.level ?? 'error',
        message,
        tags: context?.tags,
        extra: context?.extra,
      });
    },
  };
}
