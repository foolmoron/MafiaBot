# AGENTS.md

## Scope & Hierarchy

`AGENTS.md` and `CODING_STANDARDS.md` may exist at the repository root and in any subdirectory.
- Before editing files, read the root `AGENTS.md` and any `AGENTS.md` in ancestor directories of the target files.
- Subdirectory files extend or override parent rules for that subtree.
- Keep `AGENTS.md` minimal. Put code review criteria in `CODING_STANDARDS.md`, and auto-enforce any syntax, style, or mechanical check with an ESLint rule (or compiler/test check) rather than prose.

## Monorepo Layout & Boundaries

`pnpm` + Turborepo monorepo with a single deployed Cloudflare Worker:
- `packages/engine` (`@mafiabot/engine`) — Pure TypeScript game engine. Zero Cloudflare or chat-platform dependencies.
- `packages/platform-core` (`@mafiabot/platform-core`) — Platform-agnostic chat adapter interfaces. Zero platform SDKs or Cloudflare dependencies.
- `packages/platform-discord` (`@mafiabot/platform-discord`) — Discord adapter implementing `@mafiabot/platform-core`.
- `apps/worker` (`@mafiabot/worker`) — Single Cloudflare Worker + SQLite-backed Durable Objects (`wrangler.jsonc`) wiring adapters and engine.

## Verification Commands

- Affected packages only: `pnpm check:affected` (`turbo run typecheck test build --affected`)
- Full workspace or filtered: `pnpm check` (supports `--filter=<pkg-name>`, e.g. `pnpm check --filter=@mafiabot/engine`)

## Workflow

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
