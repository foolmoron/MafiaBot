# MafiaBot

Platform-agnostic Mafia game bot built in TypeScript on Cloudflare Workers + SQLite-backed Durable Objects.

## Architecture

`pnpm` + Turborepo monorepo:

- `packages/utils` (`@mafiabot/utils`) — Zero-dependency generic TypeScript utilities (`Brand`, `Prettify`, `isObj`, `hasProp`).
- `packages/telemetry` (`@mafiabot/telemetry`) — Vendor-agnostic observability interfaces (`Logger`, `ErrorReporter`, `MetricsRecorder`) and portable adapters (Sentry).
- `packages/engine` (`@mafiabot/engine`) — Pure TypeScript game engine and deterministic scenario test harness (`src/test/`). Zero Cloudflare, telemetry, or chat-platform dependencies.
- `packages/platform-core` (`@mafiabot/platform-core`) — Platform-agnostic chat adapter interfaces.
- `packages/platform-discord` (`@mafiabot/platform-discord`) — Discord adapter implementing `@mafiabot/platform-core`.
- `apps/worker` (`@mafiabot/worker`) — Cloudflare Worker + SQLite Durable Objects (`GameRoom`) wiring adapters, engine, and observability.

## Quick Start

```bash
pnpm install
cp apps/worker/.dev.vars.example apps/worker/.dev.vars
pnpm dev
```

## Verification & Testing

- Full check (format, build, lint, typecheck, test): `pnpm check`
- Affected packages only: `pnpm check:affected`
- Auto-fix lint & format: `pnpm lint:fix && pnpm format`
- Watch tests: `pnpm test:watch`

`apps/worker` tests run locally inside `workerd`/Miniflare via `@cloudflare/vitest-plugin`, exercising real SQLite Durable Object storage with zero cloud state.

## Observability & Metrics

- **Cloudflare Workers Observability** is enabled in `apps/worker/wrangler.jsonc` (`head_sampling_rate: 1`) to capture 100% of invocations, structured JSON logs, errors, and latency metrics on the free tier.
- **Swappable Telemetry Interfaces** (`Logger`, `ErrorReporter`, `MetricsRecorder`) and portable adapters live in `@mafiabot/telemetry`. Setting `SENTRY_DSN` enables lightweight Sentry error reporting via `ctx.waitUntil()`; leaving it unset cleanly no-ops in local dev and tests.

## Deployment (CI/CD)

- Pull requests and pushes to `main` run `.github/workflows/ci.yml` (format, cached build, lint, and affected typecheck/test).
- Deployments are triggered manually via `.github/workflows/deploy.yml` (`workflow_dispatch`, with an optional commit SHA, branch, or tag `ref` input).
- Sync secrets to Cloudflare with `pnpm secrets:sync`.
