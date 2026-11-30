# AGENTS.md

## Scope & Hierarchy

`AGENTS.md` and `CODING_STANDARDS.md` may exist at the repository root and in any subdirectory.

- Before editing files, read the root `AGENTS.md` and any `AGENTS.md` in ancestor directories of the target files.
- Subdirectory files extend or override parent rules for that subtree.
- Keep `AGENTS.md` minimal. Put code review criteria in `CODING_STANDARDS.md`, and auto-enforce any syntax, style, or mechanical check with an `oxlint` rule (`.oxlintrc.json`) or compiler/test check rather than prose.

## Monorepo Layout & Boundaries

`pnpm` + Turborepo monorepo with a single deployed Cloudflare Worker (serving static web assets + Durable Objects):

- `packages/utils` (`@mafiabot/utils`) — Zero-dependency generic TypeScript utilities (`Brand`, `Prettify`, `isObj`, `hasProp`).
- `packages/telemetry` (`@mafiabot/telemetry`) — Vendor-agnostic observability interfaces (`Logger`, `ErrorReporter`, `MetricsRecorder`) and portable adapters (e.g., Sentry). Zero Cloudflare or chat-platform dependencies.
- `packages/engine` (`@mafiabot/engine`) — Pure TypeScript game engine. Cross-platform utility dependencies (e.g., `zod`) are allowed; zero Cloudflare, UI/framework, telemetry, or chat-platform dependencies.
- `packages/platform-core` (`@mafiabot/platform-core`) — Platform-agnostic chat adapter interfaces, normalized `InputEvent`/command contracts, slash-command parser, and shared WebSocket protocol schemas. Zero platform SDKs or Cloudflare dependencies.
- `packages/platform-discord` (`@mafiabot/platform-discord`) — Discord adapter implementing `@mafiabot/platform-core`.
- `apps/web` (`@mafiabot/web`) — SolidJS + Vite + Tailwind CSS v4 + Kobalte web client (served via Worker static assets). Zero Cloudflare, Worker, Discord, or Node imports in `src/`. Uses `apps/web/.oxlintrc.web.json` (intentionally **not** named `.oxlintrc.json` so root `oxlint` does not auto-discover `eslint-plugin-better-tailwindcss` and slow non-web linting).
- `apps/worker` (`@mafiabot/worker`) — Single Cloudflare Worker + SQLite-backed Durable Objects (`wrangler.jsonc`) wiring adapters, telemetry, web assets, and engine.

## Verification Commands

- Full check (format, build, lint, scripts, typecheck, test): `pnpm check`
- Affected packages only: `pnpm check:affected`
- Filtered package check: `pnpm check --filter=<pkg-name>` (e.g. `pnpm check --filter=@mafiabot/engine`)
- Repo script tests (`oxlint` custom plugin, etc.): `pnpm test:scripts`
- Local web + worker dev: `pnpm start:web` (builds web, starts `wrangler dev`), or `pnpm dev:web` / `pnpm dev:worker`
- Web E2E tests (Playwright): `pnpm test:webe2e` (first-time setup: `pnpm --filter=@mafiabot/web exec playwright install chromium`)
- Auto-fix formatting & lint: `pnpm lint:fix && pnpm format`
- **Shell / Sandbox notes:**
  - Non-interactive Unix shells may not have NVM in `PATH`; if `node`/`pnpm` is missing, prepend `$HOME/.nvm/versions/node/<version>/bin` rather than skipping checks. On Windows, prefer `git grep` or PowerShell `Select-String` over `rg` if `rg` is not installed.
  - Always run mutating `pnpm` commands (`install`, `add`, `remove`, `update`), `apps/worker` tests (`workerd`/Miniflare loopback sockets), and Playwright E2E outside the sandbox (`BypassSandbox: true`). Never create manual `node_modules` symlinks as a workaround for `pnpm install`. Fresh git worktrees need `pnpm install` (outside the sandbox) before running `oxlint` or `pnpm check`.
  - Pass `-w` when modifying workspace-root devDependencies (`pnpm add -D -w <pkg>`).
  - Dependency installs enforce `pnpm-workspace.yaml` supply-chain rules (`minimumReleaseAgeExclude` / `allowBuilds` / `catalog`)—check existing keys before editing.
  - Type-aware `oxlint` is enabled by default via `.oxlintrc.json` (`options.typeAware: true`) and requires built `dist/*.d.ts` (handled automatically by `pnpm check`).
  - Pure TS packages (`packages/*`, `apps/web` unit tests) run sandboxed; if editing `apps/worker`, always run worker tests outside the sandbox before finishing.

## Workflow

0. **Session Start (Retro Check)**
   - Read `LAST_RETRO.txt` (ISO-8601 UTC timestamp). If it is older than 1 day (24 hours), ask the user up front whether to run a retro using the `retro` and `improve-codebase-architecture` skills first.
   - If the user agrees, run the retro skills, update `LAST_RETRO.txt` with the current ISO-8601 UTC timestamp when finished, and then continue with the user's original prompt.

1. **Implement**
   - Read relevant files and applicable `AGENTS.md` / `CODING_STANDARDS.md` (root and target package) before editing.
   - Keep changes scoped to the task and respect package dependency boundaries.
   - Run verification commands (`pnpm check:affected` or `pnpm check`) before review.

2. **Review** (for significant changes)
   - After implementation and local checks pass, invoke a read-only `research` subagent. Skip this for trivial edits (e.g., typos, minor doc tweaks, or one-line config changes).
   - Instruct it to:
     - Read the root `CODING_STANDARDS.md` and any `CODING_STANDARDS.md` in directories (or ancestors) of modified files.
     - Verify package boundary rules are respected.
     - Inspect `git status`, `git diff`, and any new untracked files.
     - Return findings grouped as **Blocking**, **Suggestions**, and **Nitpicks**.
   - Wait for the review subagent to complete before marking review done. Resolve all **Blocking** findings, re-run verification, and re-review after substantial follow-up edits.
