import { describe, expect, it } from "vitest";
import worker, { type Env } from "./index.js";

const mockEnv = {
  GAME_ROOM: {} as DurableObjectNamespace,
} satisfies Env;

describe("worker fetch", () => {
  it("responds ok on /health", async () => {
    const res = await worker.fetch(new Request("https://example.com/health"), mockEnv);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it("returns 404 for unknown routes", async () => {
    const res = await worker.fetch(new Request("https://example.com/unknown"), mockEnv);
    expect(res.status).toBe(404);
  });

  it("returns 500 on /interactions/discord when DISCORD_PUBLIC_KEY is unset", async () => {
    const res = await worker.fetch(
      new Request("https://example.com/interactions/discord", { method: "POST" }),
      mockEnv,
    );
    expect(res.status).toBe(500);
  });
});
