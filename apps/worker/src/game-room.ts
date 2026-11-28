import { DurableObject } from 'cloudflare:workers';
import {
  createGameRoom,
  PHASES,
  type FactionId,
  type GameId,
  type GameState,
  type ModId,
  type PlayerId,
  type RoleId,
} from '@mafiabot/engine';
import { z } from 'zod';

const gameIdSchema = z.string().transform((s) => s as GameId);
const playerIdSchema = z.string().transform((s) => s as PlayerId);
const factionIdSchema = z.string().transform((s) => s as FactionId);
const roleIdSchema = z.string().transform((s) => s as RoleId);
const modIdSchema = z.string().transform((s) => s as ModId);
const jsonPrimitiveSchema = z.union([z.string(), z.number(), z.boolean(), z.null()]);
const jsonRecordSchema = z.record(
  z.string(),
  z.union([jsonPrimitiveSchema, z.array(jsonPrimitiveSchema)]),
);

const voteSchema = z.object({
  voterId: playerIdSchema,
  targetId: z.union([z.literal('NO_LYNCH'), playerIdSchema]),
  timestampMs: z.number(),
});

const playerStateSchema = z.object({
  id: playerIdSchema,
  name: z.string(),
  alive: z.boolean(),
  deathReason: z.string().exactOptional(),
  factionId: factionIdSchema,
  roleId: roleIdSchema,
  modIds: z.array(modIdSchema),
  confirmed: z.boolean(),
  state: jsonRecordSchema,
});

const nightActionSchema = z.object({
  actorId: playerIdSchema,
  actionType: z.string(),
  targetIds: z.array(playerIdSchema),
  tags: z.array(z.enum(['redirect', 'unblockable'])).exactOptional(),
});

const killIntentSchema = z.object({
  id: z.string(),
  targetId: playerIdSchema,
  sourceId: playerIdSchema.exactOptional(),
  kind: z.enum(['kill', 'lynch', 'bomb']),
  unstoppable: z.boolean().exactOptional(),
  bulletproofable: z.boolean().exactOptional(),
  protectable: z.boolean().exactOptional(),
  delayDays: z.number().exactOptional(),
  reason: z.string(),
});

const gameStateSchema = z.object({
  id: gameIdSchema,
  phase: z.enum(PHASES),
  day: z.number(),
  hostId: playerIdSchema.exactOptional(),
  players: z.array(playerStateSchema),
  votes: z.array(voteSchema),
  voteHistory: z.array(
    z.object({
      day: z.number(),
      votes: z.array(voteSchema),
    }),
  ),
  nightActions: z.array(nightActionSchema),
  pendingKills: z.array(killIntentSchema),
  winners: z.array(playerIdSchema).exactOptional(),
  winningFactionIds: z.array(factionIdSchema).exactOptional(),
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
