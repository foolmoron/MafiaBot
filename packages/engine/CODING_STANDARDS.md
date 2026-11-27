# CODING_STANDARDS.md (`packages/engine`)

Extends root `CODING_STANDARDS.md` for the pure game engine.

- **Zero runtime or platform coupling:** Never import Cloudflare Workers APIs, Node-only I/O, `@mafiabot/telemetry`, or any chat-platform package (`@mafiabot/platform-*`).
- **Deterministic & pure:** Game state transitions must be pure functions of state + input (inject clocks/RNG rather than calling `Date.now()` or `Math.random()` directly).
- **Fast unit tests:** All engine tests must run in-process without mocks of external services.
