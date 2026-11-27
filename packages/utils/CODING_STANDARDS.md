# CODING_STANDARDS.md (`packages/utils`)

Extends root `CODING_STANDARDS.md` for generic shared utilities.

- **Zero dependencies:** Never import other `@mafiabot/*` packages, chat platform SDKs, Cloudflare APIs, or Node-only APIs.
- **Strictly generic:** Only add pure, reusable TypeScript type utilities and runtime type guards (e.g., `Brand`, `Prettify`, `isObj`, `hasProp`). Keep domain logic out of this package.
