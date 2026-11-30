# CODING_STANDARDS.md (`apps/worker`)

Extends root `CODING_STANDARDS.md` for the Cloudflare Worker host.

- **Thin host only:** Keep game rules in `@mafiabot/engine` and platform protocol details in `@mafiabot/platform-*`. The Worker only routes requests, manages Durable Object storage/alarms, and wires adapters to the engine.
- **IaC in `wrangler.jsonc`:** All bindings, Durable Object classes, and migrations must be declared in `apps/worker/wrangler.jsonc`. Note that Cloudflare Static Assets `run_worker_first` prefix globs like `"/rooms/*"` do **not** match exact `"/rooms"`—list exact routes explicitly when needed. Any environment-wide Worker middleware (IP allowlist, auth, rate limiting) that must guard static assets or SPA routes requires `"run_worker_first": true`.
- **Secrets via env:** Never hardcode tokens or keys; document required local env vars in `.dev.vars.example`.
