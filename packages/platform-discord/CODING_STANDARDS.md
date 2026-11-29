# CODING_STANDARDS.md (`packages/platform-discord`)

Extends root `CODING_STANDARDS.md` for the Discord platform adapter.

- **Boundary isolation:** Only depend on `@mafiabot/platform-core`, `@mafiabot/utils`, and standard Web APIs (never `@mafiabot/engine` or Cloudflare Workers runtime bindings).
- **Web-standard runtime:** Use standard Web Crypto and `fetch` APIs so the adapter runs identically in Cloudflare Workers, Node, and Vitest.
- **Verify signatures:** All incoming Discord Interaction requests must verify Ed25519 signatures before parsing or dispatching.
