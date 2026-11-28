import { DurableObject } from 'cloudflare:workers';
import {
  createGameRoom,
  defaultRegistry,
  gameStateSchema,
  reduce,
  type EngineEvent,
  type GameEffect,
  type GameState,
  type PlayerId,
} from '@mafiabot/engine';
import type { InputEvent } from '@mafiabot/platform-core';
import { z } from 'zod';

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

  dispatchInput(input: InputEvent): {
    handled: boolean;
    state: GameState;
    effects: readonly GameEffect[];
  } {
    const current = this.getState();
    const engineEvent = toEngineEvent(input);
    if (!engineEvent) {
      return { handled: false, state: current, effects: [] };
    }

    const result = reduce(current, engineEvent, defaultRegistry, {
      nextRandomInt: (max) => Math.floor(Math.random() * max),
    });

    this.ctx.storage.sql.exec(
      'UPDATE room_state SET state = ? WHERE id = 1',
      JSON.stringify(result.state),
    );

    return { handled: true, ...result };
  }
}

function toEngineEvent(input: InputEvent): EngineEvent | null {
  switch (input.type) {
    case 'player.join':
      return {
        type: 'player.join',
        playerId: input.userId as PlayerId,
        name: input.userName,
        timestampMs: input.timestampMs,
      };
    case 'player.leave':
      return {
        type: 'player.leave',
        playerId: input.userId as PlayerId,
        timestampMs: input.timestampMs,
      };
    case 'player.confirm':
      return {
        type: 'player.confirm',
        playerId: input.userId as PlayerId,
        timestampMs: input.timestampMs,
      };
    case 'vote.cast':
      return {
        type: 'vote.cast',
        voterId: input.userId as PlayerId,
        targetId: input.targetId as PlayerId,
        timestampMs: input.timestampMs,
      };
    case 'vote.remove':
      return {
        type: 'vote.remove',
        voterId: input.userId as PlayerId,
        timestampMs: input.timestampMs,
      };
    case 'vote.noLynch':
      return {
        type: 'vote.cast',
        voterId: input.userId as PlayerId,
        targetId: 'NO_LYNCH',
        timestampMs: input.timestampMs,
      };
    case 'night.action':
      return {
        type: 'night.action',
        actorId: input.userId as PlayerId,
        targetIds: input.targetIds.map((id) => id as PlayerId),
        timestampMs: input.timestampMs,
      };
    case 'night.cancel':
      return {
        type: 'night.cancel',
        actorId: input.userId as PlayerId,
        timestampMs: input.timestampMs,
      };
    case 'night.none':
      return {
        type: 'night.none',
        actorId: input.userId as PlayerId,
        timestampMs: input.timestampMs,
      };
    case 'game.create':
    case 'game.start':
    case 'info.players':
    case 'info.role':
    case 'info.votes':
      return null;
    default:
      const _: never = input;
  }
  return null;
}
