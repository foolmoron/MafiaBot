# CODING_STANDARDS.md

Review rubric for **MafiaBot**. Subdirectories may define their own `CODING_STANDARDS.md` to add or override rules for that subtree.

## TypeScript

- No `any`; use `unknown` and narrow it. Always use `isObj` and `hasProp` from `@mafiabot/utils` instead of manual `typeof x === 'object'` / `'prop' in x` chains (blocking in review and enforced by `scripts/check.mjs`). Avoid type assertions (`as`) except at validated boundaries.
- Use discriminated unions for mutually exclusive states and events rather than optional boolean bags.
- Explicitly type exported functions and module boundaries.

## Architecture

- Prefer deep modules over shallow pass-through wrappers.
- Do not extract single-use helper functions; inline logic at the call site unless extraction meaningfully reduces complexity or is reused.
- Keep domain logic pure and decoupled from I/O (bot SDK, database, HTTP, env).
- Infrastructure must be reproducible via infra-as-code and cross-platform Node `.mjs` scripts (not `.sh`). Tests must run locally without cloud-only state.

## Reliability & Security

- Validate external inputs (commands, webhooks, env vars, persisted data) at boundaries.
- Do not swallow errors in empty `catch` blocks; handle or propagate with context.
- Never hardcode or commit secrets.

## Testing & Diffs

- Test observable behavior and edge cases, not private internals. Name any folder containing test helpers/harnesses `test` (not `testing`) and exclude `src/test/**` from build output.
- No dead code, stray debug logs, or unrelated formatting changes.
- Any syntax, style, or mechanical check must be auto-enforced with an `oxlint` rule (`.oxlintrc.json`) or compiler flag rather than repeated manual review; flag missing rules when encountered.

## Review Output Format

Group findings into:

- **Blocking:** Bugs, type-safety holes, contract violations, security issues, or missing critical tests.
- **Suggestions:** Concrete improvements to clarity, modularity, or maintainability.
- **Nitpicks:** Optional minor style or naming notes.

Include file path, line range, reason, and a concrete fix for each item. If there are no blocking issues, state `LGTM (no blocking issues)`.
