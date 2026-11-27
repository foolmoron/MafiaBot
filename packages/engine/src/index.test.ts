import { describe, expect, it } from "vitest";
import { createLobby } from "./index.js";

describe("createLobby", () => {
  it("initializes a game in the lobby phase", () => {
    expect(createLobby("game-1")).toEqual({ id: "game-1", phase: "lobby" });
  });
});
