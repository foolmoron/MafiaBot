# CODING_STANDARDS.md

Review rubric for **MafiaBot**. Subdirectories may define their own `CODING_STANDARDS.md` to add or override rules for that subtree.

## TypeScript

- No `any`; use `unknown` and narrow it. Always use `isObj` and `hasProp` from `@mafiabot/utils` instead of manual `typeof x === 'object'` / `'prop' in x` chains (`typeof ... === 'object'` is auto-enforced by `mafiabot/no-manual-typeof-object` in `.oxlintrc.json`; `'prop' in x` chains are blocking in review). Avoid type assertions (`as`) except at validated boundaries and branded ID literals/conversions (e.g., `'town' as FactionId`).
- Use discriminated unions for mutually exclusive states and events rather than optional boolean bags.
- Explicitly type exported functions and module boundaries.

## Architecture

- Prefer deep modules over shallow pass-through wrappers.
- Do not extract single-use helper functions; inline logic at the call site unless extraction meaningfully reduces complexity or is reused.
- Keep domain logic pure and decoupled from I/O (bot SDK, database, HTTP, env).
- Infrastructure must be reproducible via infra-as-code and cross-platform Node `.mjs` scripts (not `.sh`). Tests must run locally without cloud-only state.

## Reliability & Security

- Validate external inputs (commands, webhooks, WebSocket/HTTP payloads, env vars, persisted data) at boundaries using catalog `zod` where practical.
- Do not swallow errors in empty `catch` blocks; handle or propagate with context.
- Never hardcode or commit secrets.

## Testing & Diffs

- Test observable behavior and edge cases, not private internals. Name any folder containing test helpers/harnesses `test` (not `testing`) and exclude `src/test/**` from build output.
- No dead code, stray debug logs, or unrelated formatting changes.
- Any syntax, style, or mechanical check must be auto-enforced with an `oxlint` rule (`.oxlintrc.json`) or compiler flag rather than repeated manual review; flag missing rules when encountered. Prefer established ESLint plugins via `jsPlugins` for ecosystem rules, and reserve `scripts/oxlint-plugin.mjs` (tested with `RuleTester` from `oxlint/plugins-dev` via `pnpm test:scripts`) for MafiaBot-specific invariants. Prefer targeted inline `oxlint-disable` directives in utility implementations over broad `.oxlintrc.json` glob overrides.

## Review Output Format

Group findings into:

- **Blocking:** Bugs, type-safety holes, contract violations, security issues, or missing critical tests.
- **Suggestions:** Concrete improvements to clarity, modularity, or maintainability.
- **Nitpicks:** Optional minor style or naming notes.

Include file path, line range, reason, and a concrete fix for each item. If there are no blocking issues, state `LGTM (no blocking issues)`.
