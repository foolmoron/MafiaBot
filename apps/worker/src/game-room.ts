import { DurableObject } from 'cloudflare:workers';
import { createGameRoom, type GameState } from '@mafiabot/engine';
import { z } from 'zod';

const gameStateSchema = z.object({
  id: z.string(),
  phase: z.literal('lobby'),
}) satisfies z.ZodType<GameState>;

const stateRowSchema = z.object({
  state: z.string(),
});

export class GameRoom extends DurableObject {
  constructor(ctx: DurableObjectState, env: Cloudflare.Env) {
    super(ctx, env);
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS room_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        state TEXT NOT NULL
      )
    `);
  }

  getState(): GameState {
    const rows = this.ctx.storage.sql.exec('SELECT state FROM room_state WHERE id = 1').toArray();
    const row: unknown = rows[0];

    if (row === undefined) {
      const gameRoom = createGameRoom(this.ctx.id.toString());
      this.ctx.storage.sql.exec(
        'INSERT INTO room_state (id, state) VALUES (1, ?)',
        JSON.stringify(gameRoom),
      );
      return gameRoom;
    }

    const rowResult = stateRowSchema.safeParse(row);
    if (!rowResult.success) {
      throw new Error('Invalid persisted room_state row in GameRoom storage', {
        cause: rowResult.error,
      });
    }

    let json: unknown;
    try {
      json = JSON.parse(rowResult.data.state);
    } catch (error) {
      throw new Error('Invalid persisted room_state JSON in GameRoom storage', {
        cause: error,
      });
    }

    const stateResult = gameStateSchema.safeParse(json);
    if (!stateResult.success) {
      throw new Error('Invalid persisted room_state payload in GameRoom storage', {
        cause: stateResult.error,
      });
    }

    return stateResult.data;
  }
}
