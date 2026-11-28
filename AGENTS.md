# AGENTS.md

## Scope & Hierarchy

`AGENTS.md` and `CODING_STANDARDS.md` may exist at the repository root and in any subdirectory.

- Before editing files, read the root `AGENTS.md` and any `AGENTS.md` in ancestor directories of the target files.
- Subdirectory files extend or override parent rules for that subtree.
- Keep `AGENTS.md` minimal. Put code review criteria in `CODING_STANDARDS.md`, and auto-enforce any syntax, style, or mechanical check with an `oxlint` rule (`.oxlintrc.json`) or compiler/test check rather than prose.

## Monorepo Layout & Boundaries

`pnpm` + Turborepo monorepo with a single deployed Cloudflare Worker:

- `packages/utils` (`@mafiabot/utils`) — Zero-dependency generic TypeScript utilities (`Brand`, `Prettify`, `isObj`, `hasProp`).
- `packages/telemetry` (`@mafiabot/telemetry`) — Vendor-agnostic observability interfaces (`Logger`, `ErrorReporter`, `MetricsRecorder`) and portable adapters (e.g., Sentry). Zero Cloudflare or chat-platform dependencies.
- `packages/engine` (`@mafiabot/engine`) — Pure TypeScript game engine. Cross-platform utility dependencies (e.g., `zod`) are allowed; zero Cloudflare, UI/framework, telemetry, or chat-platform dependencies.
- `packages/platform-core` (`@mafiabot/platform-core`) — Platform-agnostic chat adapter interfaces. Zero platform SDKs or Cloudflare dependencies.
- `packages/platform-discord` (`@mafiabot/platform-discord`) — Discord adapter implementing `@mafiabot/platform-core`.
- `apps/worker` (`@mafiabot/worker`) — Single Cloudflare Worker + SQLite-backed Durable Objects (`wrangler.jsonc`) wiring adapters, telemetry, and engine.

## Verification Commands

- Full check (format, build, lint, typecheck, test): `pnpm check`
- Affected packages only: `pnpm check:affected`
- Filtered package check: `pnpm check --filter=<pkg-name>` (e.g. `pnpm check --filter=@mafiabot/engine`)
- Auto-fix formatting & lint: `pnpm lint:fix && pnpm format`
- **Shell / Sandbox notes:** Non-interactive shells may not have NVM in `PATH`; if `node`/`pnpm` is missing, prepend `$HOME/.nvm/versions/node/<version>/bin` rather than skipping checks. `packageManager` pins `pnpm@12.23.0` (managed under `~/Library/pnpm/.tools/`, outside the sandbox), so `pnpm` commands that trigger version switching or `pnpm install` may need to run outside the sandbox. Dependency installs enforce `pnpm-workspace.yaml` supply-chain rules (`minimumReleaseAgeExclude` / `allowBuilds`)—check existing keys before editing. `apps/worker` tests run `workerd`/Miniflare (requires loopback sockets outside sandbox); pure TS packages run sandboxed.

## Workflow

0. **Session Start (Retro Check)**
   - Read `LAST_RETRO.txt` (ISO-8601 UTC timestamp). If it is older than 1 day (24 hours), ask the user up front whether to run a retro using the `retro` and `improve-codebase-architecture` skills first.
   - If the user agrees, run the retro skills, update `LAST_RETRO.txt` with the current ISO-8601 UTC timestamp when finished, and then continue with the user's original prompt.

1. **Implement**
   - Read relevant files and applicable `AGENTS.md` / `CODING_STANDARDS.md` (root and target package) before editing.
   - Keep changes scoped to the task and respect package dependency boundaries.
   - Run verification commands (`pnpm check:affected` or package-filtered turbo commands) before review.

2. **Review** (for significant changes)
   - After implementation and local checks pass, invoke a read-only `research` subagent. Skip this for trivial edits (e.g., typos, minor doc tweaks, or one-line config changes).
   - Instruct it to:
     - Read the root `CODING_STANDARDS.md` and any `CODING_STANDARDS.md` in directories (or ancestors) of modified files.
     - Verify package boundary rules are respected.
     - Inspect `git status`, `git diff`, and any new untracked files.
     - Return findings grouped as **Blocking**, **Suggestions**, and **Nitpicks**.
   - Resolve all **Blocking** findings, re-run verification, and re-review if changes are substantial.
