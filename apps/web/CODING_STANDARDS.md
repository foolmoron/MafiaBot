# CODING_STANDARDS.md (`apps/web`)

Extends root `CODING_STANDARDS.md` for the SolidJS web client.

- **Boundary isolation:** Browser code in `src/` must never import `@cloudflare/*`, `cloudflare:*`, `@mafiabot/worker`, `@mafiabot/platform-discord`, `discord*`, or `node:*`. Share wire protocol schemas via `@mafiabot/platform-core`.
- **Validate network boundaries:** Parse incoming WebSocket messages and `fetch` JSON responses with catalog `zod` schemas—never bare `as` casts.
- **Functional-only UI:** Every interactive control must do real work (no non-functional decorative menu bars or dead chrome).
- **Performance & CSS:** Animate only GPU-composited properties (`transform`, `opacity`) and respect `prefers-reduced-motion`. Use CSS containment / `content-visibility: auto` for chat logs and `requestAnimationFrame` for scroll updates.
- **Testing & tooling:** Keep `vitest.config.ts` separate from `vite.config.ts` (avoids `vite-plugin-solid` forcing `jsdom` and keeps `e2e/` out of Vitest). Add `data-testid` attributes to interactive Kobalte controls for stable Playwright E2E selectors. Keep `.oxlintrc.web.json` named with `.web.` so root `oxlint` does not auto-discover it.
