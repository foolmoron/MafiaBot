# CODING_STANDARDS.md (`packages/telemetry`)

Extends root `CODING_STANDARDS.md` for vendor-agnostic observability and error reporting.

- **Runtime & platform neutral:** Never import `@mafiabot/engine`, `@mafiabot/platform-*`, `@mafiabot/worker`, or Cloudflare/Node-only APIs. Use standard Web APIs (`fetch`, `crypto`, `URL`, `console`) so telemetry works in Cloudflare Workers, Node, and Vitest.
- **Swappable vendor adapters:** All external backends (e.g., Sentry) must sit behind `Logger`, `ErrorReporter`, or `MetricsRecorder` interfaces and never throw uncaught transport errors into application code.
