import { z } from 'zod';
import {
  PHASES,
  type EngineEvent,
  type FactionId,
  type GameId,
  type GameState,
  type ModId,
  type PlayerId,
  type RecordedInput,
  type RoleAssignment,
  type RoleId,
} from './types.js';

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

export const roleAssignmentSchema = z.object({
  playerId: playerIdSchema,
  factionId: factionIdSchema,
  roleId: roleIdSchema,
  modIds: z.array(modIdSchema).exactOptional(),
}) satisfies z.ZodType<RoleAssignment>;

export const engineEventSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('player.join'),
    playerId: playerIdSchema,
    name: z.string(),
    timestampMs: z.number(),
  }),
  z.object({
    type: z.literal('player.leave'),
    playerId: playerIdSchema,
    timestampMs: z.number(),
  }),
  z.object({
    type: z.literal('game.start'),
    assignments: z.array(roleAssignmentSchema),
    requireConfirm: z.boolean().exactOptional(),
    timestampMs: z.number(),
  }),
  z.object({
    type: z.literal('player.confirm'),
    playerId: playerIdSchema,
    timestampMs: z.number(),
  }),
  z.object({
    type: z.literal('vote.cast'),
    voterId: playerIdSchema,
    targetId: z.union([z.literal('NO_LYNCH'), playerIdSchema]),
    timestampMs: z.number(),
  }),
  z.object({
    type: z.literal('vote.remove'),
    voterId: playerIdSchema,
    timestampMs: z.number(),
  }),
  z.object({
    type: z.literal('night.action'),
    actorId: playerIdSchema,
    targetIds: z.array(playerIdSchema),
    timestampMs: z.number(),
  }),
  z.object({
    type: z.literal('night.cancel'),
    actorId: playerIdSchema,
    timestampMs: z.number(),
  }),
  z.object({
    type: z.literal('night.none'),
    actorId: playerIdSchema,
    timestampMs: z.number(),
  }),
  z.object({
    type: z.literal('phase.timeout'),
    timestampMs: z.number(),
  }),
]) satisfies z.ZodType<EngineEvent>;

export const recordedInputSchema = engineEventSchema satisfies z.ZodType<RecordedInput>;

export const nonEmptyVersionSchema = z
  .string()
  .min(1)
  .refine((v) => v.trim().length > 0, 'Game version must be a non-empty string');

export const gameStateSchema = z.object({
  id: gameIdSchema,
  version: nonEmptyVersionSchema.default('dev'),
  rngSeed: z.number().int().nonnegative().default(0),
  rngState: z.number().int().nonnegative().default(0),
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
  inputs: z.array(recordedInputSchema).default([]),
  winners: z.array(playerIdSchema).exactOptional(),
  winningFactionIds: z.array(factionIdSchema).exactOptional(),
}) satisfies z.ZodType<GameState>;
