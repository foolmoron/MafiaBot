# CODING_STANDARDS.md (`packages/platform-core`)

Extends root `CODING_STANDARDS.md` for the platform-agnostic chat contract.

- **Platform-neutral only:** Never import Discord, Slack, Telegram, or Cloudflare-specific libraries or types.
- **Minimal, composable contracts:** Define normalized events, outgoing messages, and adapter interfaces using standard Web APIs (`Request`, `Response`) and plain TypeScript types.
