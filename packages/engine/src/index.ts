export interface GameInfo {
  readonly id: string;
  readonly phase: "lobby";
}

export function createLobby(id: string): GameInfo {
  return { id, phase: "lobby" };
}
