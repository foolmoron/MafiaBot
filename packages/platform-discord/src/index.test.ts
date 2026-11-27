import { describe, expect, it } from "vitest";
import { createDiscordAdapter } from "./index.js";

describe("createDiscordAdapter", () => {
  it("rejects non-POST requests", async () => {
    const adapter = createDiscordAdapter({ publicKey: "test-key" });
    const res = await adapter.handleRequest(new Request("https://example.com", { method: "GET" }));
    expect(res.status).toBe(405);
  });
});
