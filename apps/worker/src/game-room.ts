import { DurableObject } from 'cloudflare:workers';
import { createLobby, type GameInfo } from '@mafiabot/engine';
import { hasProp, isObj } from '@mafiabot/utils';

export class GameRoom extends DurableObject {
  constructor(ctx: DurableObjectState, env: Cloudflare.Env) {
    super(ctx, env);
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS room_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        room_id TEXT NOT NULL,
        phase TEXT NOT NULL
      )
    `);
  }

  getState(): GameInfo {
    const rows = this.ctx.storage.sql
      .exec('SELECT room_id, phase FROM room_state WHERE id = 1')
      .toArray();
    const row: unknown = rows[0];

    if (row === undefined) {
      const lobby = createLobby(this.ctx.id.toString());
      this.ctx.storage.sql.exec(
        'INSERT INTO room_state (id, room_id, phase) VALUES (1, ?, ?)',
        lobby.id,
        lobby.phase,
      );
      return lobby;
    }

    if (
      isObj(row) &&
      hasProp(row, 'room_id', 'string') &&
      hasProp(row, 'phase', 'string') &&
      row.phase === 'lobby'
    ) {
      return { id: row.room_id, phase: 'lobby' };
    }

    throw new Error('Invalid persisted room_state row in GameRoom storage');
  }
}
