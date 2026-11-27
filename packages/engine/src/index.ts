export interface GameState {
  readonly id: string;
  readonly phase: 'lobby';
}

export function createGameRoom(id: string): GameState {
  return { id, phase: 'lobby' };
}
