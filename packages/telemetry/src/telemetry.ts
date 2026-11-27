export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export type LogContext = Readonly<Record<string, unknown>>;

export interface Logger {
  debug(message: string, context?: LogContext): void;
  info(message: string, context?: LogContext): void;
  warn(message: string, context?: LogContext): void;
  error(message: string, context?: LogContext): void;
  child(context: LogContext): Logger;
}

export interface ErrorContext {
  readonly tags?: Readonly<Record<string, string>>;
  readonly extra?: LogContext;
  readonly level?: 'warning' | 'error' | 'fatal';
}

export interface ErrorReporter {
  captureException(error: unknown, context?: ErrorContext): Promise<void>;
  captureMessage(message: string, context?: ErrorContext): Promise<void>;
}

export type MetricTags = Readonly<Record<string, string | number | boolean>>;

export interface MetricsRecorder {
  increment(name: string, value?: number, tags?: MetricTags): void;
  timing(name: string, durationMs: number, tags?: MetricTags): void;
  gauge(name: string, value: number, tags?: MetricTags): void;
}

export interface Telemetry {
  readonly logger: Logger;
  readonly errors: ErrorReporter;
  readonly metrics: MetricsRecorder;
}

export interface StructuredLogEntry {
  readonly timestamp: string;
  readonly level: LogLevel;
  readonly message: string;
  readonly [key: string]: unknown;
}

export function createConsoleJsonLogger(baseContext: LogContext = {}): Logger {
  const emit = (level: LogLevel, message: string, context?: LogContext): void => {
    const timestamp = new Date().toISOString();
    const entry: StructuredLogEntry = {
      ...baseContext,
      ...context,
      timestamp,
      level,
      message,
    };
    let serialized: string;
    try {
      serialized = JSON.stringify(entry);
    } catch {
      serialized = JSON.stringify({ timestamp, level, message, serializationError: true });
    }
    if (level === 'error') {
      console.error(serialized);
    } else if (level === 'warn') {
      console.warn(serialized);
    } else {
      console.log(serialized);
    }
  };

  return {
    debug: (message, context) => {
      emit('debug', message, context);
    },
    info: (message, context) => {
      emit('info', message, context);
    },
    warn: (message, context) => {
      emit('warn', message, context);
    },
    error: (message, context) => {
      emit('error', message, context);
    },
    child: (context) => createConsoleJsonLogger({ ...baseContext, ...context }),
  };
}

export function createStructuredMetricsRecorder(logger: Logger): MetricsRecorder {
  return {
    increment: (name, value = 1, tags) => {
      logger.info('metric', {
        type: 'metric',
        metric: name,
        kind: 'counter',
        value,
        ...(tags ? { tags } : {}),
      });
    },
    timing: (name, durationMs, tags) => {
      logger.info('metric', {
        type: 'metric',
        metric: name,
        kind: 'timing',
        value: durationMs,
        unit: 'ms',
        ...(tags ? { tags } : {}),
      });
    },
    gauge: (name, value, tags) => {
      logger.info('metric', {
        type: 'metric',
        metric: name,
        kind: 'gauge',
        value,
        ...(tags ? { tags } : {}),
      });
    },
  };
}

export function createNoopErrorReporter(): ErrorReporter {
  return {
    captureException: () => Promise.resolve(),
    captureMessage: () => Promise.resolve(),
  };
}

export function createNoopLogger(): Logger {
  const noop: Logger = {
    debug: () => undefined,
    info: () => undefined,
    warn: () => undefined,
    error: () => undefined,
    child: () => noop,
  };
  return noop;
}

export function createNoopMetricsRecorder(): MetricsRecorder {
  return {
    increment: () => undefined,
    timing: () => undefined,
    gauge: () => undefined,
  };
}

export function createNoopTelemetry(): Telemetry {
  return {
    logger: createNoopLogger(),
    errors: createNoopErrorReporter(),
    metrics: createNoopMetricsRecorder(),
  };
}

export interface RecordedLog {
  readonly level: LogLevel;
  readonly message: string;
  readonly context: LogContext;
}

export type RecordedError =
  | {
      readonly kind: 'exception';
      readonly error: unknown;
      readonly context?: ErrorContext;
    }
  | {
      readonly kind: 'message';
      readonly message: string;
      readonly context?: ErrorContext;
    };

export interface RecordedMetric {
  readonly kind: 'counter' | 'timing' | 'gauge';
  readonly name: string;
  readonly value: number;
  readonly tags?: MetricTags;
}

export interface MemoryTelemetry extends Telemetry {
  readonly logs: RecordedLog[];
  readonly capturedErrors: RecordedError[];
  readonly recordedMetrics: RecordedMetric[];
}

export function createMemoryTelemetry(): MemoryTelemetry {
  const logs: RecordedLog[] = [];
  const capturedErrors: RecordedError[] = [];
  const recordedMetrics: RecordedMetric[] = [];

  const makeLogger = (baseContext: LogContext): Logger => ({
    debug: (message, context) => {
      logs.push({ level: 'debug', message, context: { ...baseContext, ...context } });
    },
    info: (message, context) => {
      logs.push({ level: 'info', message, context: { ...baseContext, ...context } });
    },
    warn: (message, context) => {
      logs.push({ level: 'warn', message, context: { ...baseContext, ...context } });
    },
    error: (message, context) => {
      logs.push({ level: 'error', message, context: { ...baseContext, ...context } });
    },
    child: (context) => makeLogger({ ...baseContext, ...context }),
  });

  return {
    logs,
    capturedErrors,
    recordedMetrics,
    logger: makeLogger({}),
    errors: {
      captureException: (error, context) => {
        capturedErrors.push({
          kind: 'exception',
          error,
          ...(context ? { context } : {}),
        });
        return Promise.resolve();
      },
      captureMessage: (message, context) => {
        capturedErrors.push({
          kind: 'message',
          message,
          ...(context ? { context } : {}),
        });
        return Promise.resolve();
      },
    },
    metrics: {
      increment: (name, value = 1, tags) => {
        recordedMetrics.push({
          kind: 'counter',
          name,
          value,
          ...(tags ? { tags } : {}),
        });
      },
      timing: (name, durationMs, tags) => {
        recordedMetrics.push({
          kind: 'timing',
          name,
          value: durationMs,
          ...(tags ? { tags } : {}),
        });
      },
      gauge: (name, value, tags) => {
        recordedMetrics.push({
          kind: 'gauge',
          name,
          value,
          ...(tags ? { tags } : {}),
        });
      },
    },
  };
}
