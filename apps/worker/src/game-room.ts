import { DurableObject } from 'cloudflare:workers';
import {
  buildDefaultAssignments,
  buildPlayerListBlocks,
  buildVoteTallyBlocks,
  createGameRoom,
  defaultRegistry,
  gameStateSchema,
  mainChannelId as engineMainChannelId,
  reduce,
  resolvePlayerRole,
  type EngineEvent,
  type GameEffect,
  type GameState,
  type PlayerId,
} from '@mafiabot/engine';
import {
  CHANNEL_KINDS,
  SENDER_KINDS,
  channelPermissionsSchema,
  clientMessageSchema,
  createPlainTextRenderer,
  parseSlashCommand,
  renderBlockSchema,
  type BlockRenderer,
  type ChannelKind,
  type ChannelPermissions,
  type ChannelService,
  type ChannelView,
  type ChatMessageView,
  type FeedbackReceipt,
  type FeedbackSubmission,
  type InputCommand,
  type InputDispatchResult,
  type InputEvent,
  type PlatformChannelId,
  type PlatformUserId,
  type PublicGameView,
  type RenderBlock,
  type RenderedMessage,
  type SelfPlayerView,
  type SenderKind,
  type ServerMessage,
} from '@mafiabot/platform-core';
import { createDiscordChannelService, createDiscordRenderer } from '@mafiabot/platform-discord';
import { isObj } from '@mafiabot/utils';
import { z } from 'zod';
import { extractClientIp } from './allowlist';
import { deriveIpUsernamePlayerId } from './identity';
import { submitFeedbackToLinear, type LinearTransport } from './linear';
import { FixedWindowRateLimiter, FREE_TIER_LIMITS } from './rate-limit';

const stateRowSchema = z.object({
  state: z.string(),
});

const sessionRowSchema = z.object({
  player_id: z.string(),
});

const channelMappingRowSchema = z.object({
  platform_id: z.string(),
});

const channelRowSchema = z.object({
  id: z.string(),
  kind: z.enum(CHANNEL_KINDS),
  name: z.string(),
  members_json: z.string(),
  permissions_json: z.string(),
});

const messageRowSchema = z.object({
  id: z.string(),
  channel_id: z.string(),
  sender_id: z.string(),
  sender_name: z.string(),
  sender_kind: z.enum(SENDER_KINDS),
  text: z.string(),
  blocks_json: z.string().nullable(),
  timestamp_ms: z.number(),
});

const sessionAttachmentSchema = z.object({
  playerId: z.string(),
  name: z.string(),
  roomId: z.string(),
  clientIp: z.string().default('127.0.0.1'),
});

const renderBlocksArraySchema = z.array(renderBlockSchema);

type SessionAttachment = z.infer<typeof sessionAttachmentSchema>;

interface StoredChannel {
  readonly id: string;
  readonly kind: ChannelKind;
  readonly name: string;
  readonly members: string[];
  readonly permissions: Record<string, ChannelPermissions>;
}

const MAIN_CHANNEL_ID = 'main';
const BOT_SENDER_ID = 'mafiabot';
const BOT_SENDER_NAME = 'MafiaBot';

const HELP_TEXT =
  'Commands: /join, /leave, /start, /confirm, /vote <player>, /unvote, /nolynch, /action <player>, /cancel, /none, /players, /votes, /role, /help';

function wsDmChannelId(playerId: string): string {
  return `dm:${playerId}`;
}

function extractDmPlayerId(logicalId: string, gameId: string): string | null {
  const prefix = `game:${gameId}:dm:`;
  if (logicalId.startsWith(prefix)) {
    const id = logicalId.slice(prefix.length);
    return id.length > 0 ? id : null;
  }
  if (logicalId.startsWith('dm:')) {
    const id = logicalId.slice(3);
    return id.length > 0 ? id : null;
  }
  return null;
}

export class GameRoom extends DurableObject {
  private readonly wsRateLimiter = new FixedWindowRateLimiter();

  constructor(ctx: DurableObjectState, env: Cloudflare.Env) {
    super(ctx, env);
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS room_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        state TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS room_sessions (
        token TEXT PRIMARY KEY,
        player_id TEXT NOT NULL UNIQUE
      );
      CREATE TABLE IF NOT EXISTS channel_mappings (
        logical_id TEXT PRIMARY KEY,
        platform_id TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS room_channels (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL,
        name TEXT NOT NULL,
        members_json TEXT NOT NULL,
        permissions_json TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS room_messages (
        id TEXT PRIMARY KEY,
        channel_id TEXT NOT NULL,
        sender_id TEXT NOT NULL,
        sender_name TEXT NOT NULL,
        sender_kind TEXT NOT NULL,
        text TEXT NOT NULL,
        blocks_json TEXT,
        timestamp_ms INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_room_messages_channel_time
        ON room_messages (channel_id, timestamp_ms);
      CREATE TABLE IF NOT EXISTS room_feedback (
        id TEXT PRIMARY KEY,
        payload_json TEXT NOT NULL,
        ticket_id TEXT,
        created_at_ms INTEGER NOT NULL
      );
    `);
    this.ensureChannel(MAIN_CHANNEL_ID, 'main', 'Town');
  }

  override fetch(request: Request): Response {
    const upgradeHeader = request.headers.get('Upgrade');
    if (upgradeHeader?.toLowerCase() !== 'websocket') {
      return new Response('Expected WebSocket upgrade', { status: 426 });
    }

    if (this.ctx.getWebSockets().length >= FREE_TIER_LIMITS.maxWsConnectionsPerRoom) {
      return new Response(
        JSON.stringify({
          code: 'RATE_LIMITED',
          message: 'Room connection limit reached.',
          retryAfterMs: 10_000,
        }),
        {
          status: 429,
          headers: { 'Content-Type': 'application/json', 'Retry-After': '10' },
        },
      );
    }

    const url = new URL(request.url);
    const roomId = url.searchParams.get('roomId') ?? this.ctx.id.toString();
    const clientIp = extractClientIp(request);

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];

    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({
      playerId: '',
      name: '',
      roomId,
      clientIp,
    } satisfies SessionAttachment);

    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, rawMessage: string | ArrayBuffer): Promise<void> {
    const byteLength =
      typeof rawMessage === 'string'
        ? new TextEncoder().encode(rawMessage).byteLength
        : rawMessage.byteLength;

    if (byteLength > FREE_TIER_LIMITS.maxWsFeedbackPayloadBytes) {
      this.sendToSocket(ws, {
        type: 'error',
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Message payload exceeds maximum allowed size.',
      });
      return;
    }

    const text = typeof rawMessage === 'string' ? rawMessage : new TextDecoder().decode(rawMessage);

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(text);
    } catch {
      this.sendToSocket(ws, {
        type: 'error',
        code: 'INVALID_JSON',
        message: 'Malformed JSON payload',
      });
      return;
    }

    const parsed = clientMessageSchema.safeParse(parsedJson);
    if (!parsed.success) {
      this.sendToSocket(ws, {
        type: 'error',
        code: 'INVALID_MESSAGE',
        message: 'Invalid WebSocket message format',
      });
      return;
    }

    const msg = parsed.data;
    if (msg.type !== 'feedback.submit' && byteLength > FREE_TIER_LIMITS.maxWsPayloadBytes) {
      this.sendToSocket(ws, {
        type: 'error',
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Message payload exceeds maximum allowed size.',
      });
      return;
    }

    if (msg.type === 'ping') {
      this.sendToSocket(ws, { type: 'pong' });
      return;
    }

    const currentAttachment = this.getAttachment(ws);

    if (msg.type === 'auth') {
      const clientIp = currentAttachment?.clientIp ?? '127.0.0.1';
      const publicPlayerId = await deriveIpUsernamePlayerId(
        clientIp,
        msg.name,
        this.env.IDENTITY_SALT,
      );
      const nextAttachment: SessionAttachment = {
        playerId: publicPlayerId,
        name: msg.name,
        roomId: currentAttachment?.roomId ?? this.ctx.id.toString(),
        clientIp,
      };
      ws.serializeAttachment(nextAttachment);
      this.ensureDmChannel(publicPlayerId);
      this.sendSnapshot(ws, nextAttachment);
      this.broadcastStateToAll();
      return;
    }

    if (!currentAttachment || !currentAttachment.playerId) {
      this.sendToSocket(ws, {
        type: 'error',
        code: 'UNAUTHENTICATED',
        message: 'Send an auth message before interacting with the room',
      });
      return;
    }

    const msgLimit = this.wsRateLimiter.check(
      `ws:${currentAttachment.playerId}`,
      FREE_TIER_LIMITS.wsMessage,
    );
    if (!msgLimit.allowed) {
      this.sendToSocket(ws, {
        type: 'error',
        code: 'RATE_LIMITED',
        message: 'You are sending messages too quickly. Please wait a moment.',
        retryAfterMs: msgLimit.retryAfterMs,
      });
      return;
    }

    if (msg.type === 'feedback.submit') {
      const fbLimit = this.wsRateLimiter.check(
        `fb:${currentAttachment.playerId}`,
        FREE_TIER_LIMITS.wsFeedback,
      );
      if (!fbLimit.allowed) {
        this.sendToSocket(ws, {
          type: 'error',
          code: 'RATE_LIMITED',
          message: 'Feedback rate limit reached. Please try again later.',
          retryAfterMs: fbLimit.retryAfterMs,
        });
        return;
      }

      const receipt = await this.submitFeedback(msg.submission, currentAttachment);
      this.sendToSocket(ws, { type: 'feedback.ack', receipt });
      return;
    }

    if (msg.type === 'chat.send') {
      await this.handleChatSend(ws, currentAttachment, msg.channelId, msg.text);
      return;
    }

    await this.handleWsCommand(
      ws,
      currentAttachment,
      msg.channelId ?? MAIN_CHANNEL_ID,
      msg.command,
    );
  }

  override webSocketClose(ws: WebSocket): void {
    try {
      ws.close(1000, 'Closed');
    } catch {
      // Socket may already be closing or closed.
    }
    this.broadcastStateToAll();
  }

  override webSocketError(ws: WebSocket): void {
    try {
      ws.close(1011, 'Socket error');
    } catch {
      // Ignore close error on broken socket.
    }
    this.broadcastStateToAll();
  }

  getState(): GameState {
    const rows = this.ctx.storage.sql.exec('SELECT state FROM room_state WHERE id = 1').toArray();
    const row: unknown = rows[0];

    if (row === undefined) {
      const version = this.env.GAME_VERSION?.trim() || 'dev';
      const seedBytes = new Uint32Array(1);
      crypto.getRandomValues(seedBytes);
      const gameRoom = createGameRoom(this.ctx.id.toString(), version, seedBytes[0] ?? 0);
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

  async submitFeedback(
    submission: FeedbackSubmission,
    session?: SessionAttachment,
    transport?: LinearTransport,
  ): Promise<FeedbackReceipt> {
    const state = this.getState();
    const enriched: FeedbackSubmission = {
      ...submission,
      version: state.version,
      gameState: state,
      context: {
        ...submission.context,
        roomId: submission.context.roomId ?? session?.roomId ?? this.ctx.id.toString(),
        userId: submission.context.userId ?? session?.playerId,
        userName: submission.context.userName ?? session?.name,
      },
    };

    let receipt: FeedbackReceipt;
    try {
      receipt = await submitFeedbackToLinear(
        enriched,
        {
          apiKey: this.env.LINEAR_API_KEY,
          teamId: this.env.LINEAR_TEAM_ID,
          projectId: this.env.LINEAR_PROJECT_ID,
          labelName: this.env.LINEAR_FEEDBACK_LABEL,
          labelId: this.env.LINEAR_FEEDBACK_LABEL_ID,
        },
        transport,
      );
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Unknown error';
      receipt = {
        accepted: false,
        message: `Failed to create Linear ticket: ${msg}`,
      };
    }

    const feedbackId = crypto.randomUUID();
    this.ctx.storage.sql.exec(
      'INSERT INTO room_feedback (id, payload_json, ticket_id, created_at_ms) VALUES (?, ?, ?, ?)',
      feedbackId,
      JSON.stringify(enriched),
      receipt.ticketId ?? null,
      Date.now(),
    );

    return receipt;
  }

  async dispatchInput(input: InputEvent): Promise<{
    readonly handled: boolean;
    readonly reply?: string;
    readonly ephemeral?: boolean;
    readonly state: GameState;
    readonly effects: readonly GameEffect[];
  }> {
    const current = this.getState();

    if (input.platform === 'discord') {
      const logicalMain = engineMainChannelId(current.id);
      if (!this.getChannelMapping(logicalMain)) {
        this.setChannelMapping(logicalMain, input.channelId);
      }
    }

    const renderer =
      input.platform === 'discord' ? createDiscordRenderer() : this.createWsRenderer(current);

    const channelService =
      input.platform === 'discord'
        ? this.env.DISCORD_BOT_TOKEN
          ? createDiscordChannelService({
              botToken: this.env.DISCORD_BOT_TOKEN,
              ...(input.contextId ? { guildId: input.contextId } : {}),
            })
          : null
        : this.createWsChannelService(current.id);

    return this.executeCommand(input, current, renderer, channelService);
  }

  private async handleChatSend(
    ws: WebSocket,
    session: SessionAttachment,
    channelId: string,
    text: string,
  ): Promise<void> {
    const channel = this.getChannel(channelId);
    if (!channel || !this.canReadChannel(channel, session.playerId)) {
      this.sendToSocket(ws, {
        type: 'error',
        code: 'CHANNEL_FORBIDDEN',
        message: 'You do not have access to this channel.',
      });
      return;
    }

    const state = this.getState();
    const parsedCmd = parseSlashCommand(text, state.players);

    if (parsedCmd.kind === 'error') {
      this.sendBotReply(session.playerId, channelId, parsedCmd.message);
      return;
    }

    if (parsedCmd.kind === 'command') {
      await this.handleWsCommand(ws, session, channelId, parsedCmd.command);
      return;
    }

    if (!this.canWriteChannel(channel, session.playerId)) {
      this.sendToSocket(ws, {
        type: 'error',
        code: 'CHANNEL_READ_ONLY',
        message: 'You cannot send messages in this channel right now.',
      });
      return;
    }

    const message = this.persistMessage({
      channelId,
      senderId: session.playerId,
      senderName: session.name,
      senderKind: 'player',
      text,
    });
    this.broadcastMessage(channel, message);
  }

  private async handleWsCommand(
    ws: WebSocket,
    session: SessionAttachment,
    channelId: string,
    command: InputCommand,
  ): Promise<void> {
    const requestedChannel = this.getChannel(channelId);
    if (!requestedChannel || !this.canReadChannel(requestedChannel, session.playerId)) {
      this.sendToSocket(ws, {
        type: 'error',
        code: 'CHANNEL_FORBIDDEN',
        message: 'You do not have access to this channel.',
      });
      return;
    }

    const input: InputEvent = {
      ...command,
      platform: 'ws',
      channelId,
      userId: session.playerId,
      userName: session.name,
      timestampMs: Date.now(),
    };

    const current = this.getState();
    const renderer = this.createWsRenderer(current);
    const channelService = this.createWsChannelService(current.id);
    const result = await this.executeCommand(input, current, renderer, channelService);

    if (result.reply) {
      const targetChannel =
        command.type === 'info.role' ||
        command.type === 'night.action' ||
        command.type === 'night.cancel' ||
        command.type === 'night.none'
          ? wsDmChannelId(session.playerId)
          : channelId;

      if (result.ephemeral === false) {
        this.broadcastSystemMessage(MAIN_CHANNEL_ID, result.reply);
      } else {
        this.sendBotReply(session.playerId, targetChannel, result.reply);
      }
    }

    this.broadcastStateToAll();
  }

  private async executeCommand(
    input: InputEvent,
    current: GameState,
    renderer: BlockRenderer,
    channelService: ChannelService | null,
  ): Promise<
    InputDispatchResult & {
      readonly handled: boolean;
      readonly state: GameState;
      readonly effects: readonly GameEffect[];
    }
  > {
    switch (input.type) {
      case 'game.create':
        return {
          handled: true,
          reply:
            current.phase === 'lobby'
              ? 'Game lobby is ready. Players can use /join to enter.'
              : `A game is already in progress (phase: ${current.phase}).`,
          ephemeral: false,
          state: current,
          effects: [],
        };

      case 'info.help':
        return {
          handled: true,
          reply: HELP_TEXT,
          ephemeral: true,
          state: current,
          effects: [],
        };

      case 'feedback.submit': {
        const fbLimit = this.wsRateLimiter.check(`fb:${input.userId}`, FREE_TIER_LIMITS.wsFeedback);
        if (!fbLimit.allowed) {
          return {
            handled: true,
            reply: 'Feedback rate limit reached. Please try again later.',
            ephemeral: true,
            state: current,
            effects: [],
          };
        }
        const submission: FeedbackSubmission = {
          description: input.description,
          screenshot: input.screenshot ?? null,
          gameState: current,
          version: input.version ?? current.version,
          context: input.context ?? {
            platform: input.platform,
            roomId: current.id,
            channelId: input.channelId,
            userId: input.userId,
            userName: input.userName,
            timestampMs: input.timestampMs,
          },
        };
        const receipt = await this.submitFeedback(submission);
        return {
          handled: true,
          reply: receipt.ticketUrl ? `${receipt.message} (${receipt.ticketUrl})` : receipt.message,
          ephemeral: true,
          state: current,
          effects: [],
        };
      }

      case 'info.players': {
        if (current.players.length === 0) {
          return {
            handled: true,
            reply: 'No players have joined the game yet.',
            ephemeral: true,
            state: current,
            effects: [],
          };
        }
        const blocks = buildPlayerListBlocks(current.players, current.phase === 'game-over');
        return {
          handled: true,
          reply: renderer.render(blocks).content,
          ephemeral: true,
          state: current,
          effects: [],
        };
      }

      case 'info.votes': {
        if (current.votes.length === 0) {
          return {
            handled: true,
            reply: 'No votes cast yet.',
            ephemeral: true,
            state: current,
            effects: [],
          };
        }
        const blocks = buildVoteTallyBlocks(current.votes, current.players);
        return {
          handled: true,
          reply: renderer.render(blocks).content,
          ephemeral: true,
          state: current,
          effects: [],
        };
      }

      case 'info.role': {
        const player = current.players.find((p) => p.id === input.userId);
        if (!player) {
          return {
            handled: true,
            reply: 'You are not in the game yet. Type /join.',
            ephemeral: true,
            state: current,
            effects: [],
          };
        }
        if (current.phase === 'lobby') {
          return {
            handled: true,
            reply: 'Roles have not been assigned yet. Wait for /start.',
            ephemeral: true,
            state: current,
            effects: [],
          };
        }
        const resolvedRole = resolvePlayerRole(player, defaultRegistry);
        const factionDef = defaultRegistry.factions[player.factionId];
        return {
          handled: true,
          reply: `Your role: ${resolvedRole.name} (${factionDef?.name ?? player.factionId})`,
          ephemeral: true,
          state: current,
          effects: [],
        };
      }

      case 'game.start': {
        if (current.phase !== 'lobby') {
          return {
            handled: true,
            reply: 'Game has already started.',
            ephemeral: true,
            state: current,
            effects: [],
          };
        }
        if (current.players.length < 2) {
          return {
            handled: true,
            reply: 'Need at least 2 players to start. Have players type /join first.',
            ephemeral: true,
            state: current,
            effects: [],
          };
        }
        const assignments = buildDefaultAssignments(current.players, {
          nextRandomInt: (max) => Math.floor(Math.random() * max),
        });
        const result = await this.applyEngineEvent(
          current,
          {
            type: 'game.start',
            assignments,
            requireConfirm: false,
            timestampMs: input.timestampMs,
          },
          input.platform,
          channelService,
          input.contextId,
        );
        return {
          handled: true,
          reply: `Game started! Phase: ${result.state.phase} (Day ${result.state.day}). Check your MafiaBot DM for your role.`,
          ephemeral: false,
          state: result.state,
          effects: result.effects,
        };
      }

      case 'player.join':
      case 'player.leave':
      case 'player.confirm':
      case 'vote.cast':
      case 'vote.remove':
      case 'vote.noLynch':
      case 'night.action':
      case 'night.cancel':
      case 'night.none': {
        const engineEvent = toEngineEvent(input);
        if (!engineEvent) {
          return { handled: false, state: current, effects: [] };
        }
        const result = await this.applyEngineEvent(
          current,
          engineEvent,
          input.platform,
          channelService,
          input.contextId,
        );
        if (result.state === current && result.effects.length === 0) {
          return {
            handled: true,
            reply: `Command ${input.type} had no effect in the current phase (${current.phase}).`,
            ephemeral: true,
            state: result.state,
            effects: result.effects,
          };
        }
        const feedback = buildCommandFeedback(input, current);
        return {
          handled: true,
          ...feedback,
          state: result.state,
          effects: result.effects,
        };
      }
    }
  }

  private async applyEngineEvent(
    current: GameState,
    engineEvent: EngineEvent,
    platform: InputEvent['platform'],
    channelService: ChannelService | null,
    contextId?: string,
  ): Promise<{ state: GameState; effects: readonly GameEffect[] }> {
    const result = reduce(current, engineEvent, defaultRegistry);

    this.ctx.storage.sql.exec(
      'UPDATE room_state SET state = ? WHERE id = 1',
      JSON.stringify(result.state),
    );

    if (channelService) {
      const renderer =
        platform === 'discord' ? createDiscordRenderer() : this.createWsRenderer(result.state);
      await this.executeEffects(
        result.effects,
        result.state,
        platform,
        channelService,
        renderer,
        contextId,
      );
    }

    return result;
  }

  private async executeEffects(
    effects: readonly GameEffect[],
    state: GameState,
    platform: InputEvent['platform'],
    channelService: ChannelService,
    renderer: BlockRenderer,
    contextId?: string,
  ): Promise<void> {
    const resolveTargetChannel = async (logicalId: string): Promise<PlatformChannelId | null> => {
      if (platform !== 'discord') {
        return this.resolveWsChannelId(logicalId, state.id);
      }

      const mapped = this.getChannelMapping(logicalId);
      if (mapped) {
        return mapped;
      }

      const dmUserId = extractDmPlayerId(logicalId, state.id);
      if (dmUserId) {
        const created = await channelService.createChannel({
          logicalId: dmUserId,
          kind: 'dm',
          name: BOT_SENDER_NAME,
        });
        this.setChannelMapping(logicalId, created);
        return created;
      }

      return null;
    };

    for (const effect of effects) {
      try {
        switch (effect.type) {
          case 'channel.create': {
            if (platform === 'discord') {
              const existing = this.getChannelMapping(effect.channelId);
              if (!existing) {
                const logicalId =
                  effect.kind === 'dm'
                    ? (extractDmPlayerId(effect.channelId, state.id) ?? effect.channelId)
                    : effect.channelId;
                const created = await channelService.createChannel({
                  logicalId,
                  kind: effect.kind,
                  name: effect.name,
                  ...(contextId ? { parentContextId: contextId } : {}),
                });
                this.setChannelMapping(effect.channelId, created);
              }
            } else {
              await channelService.createChannel({
                logicalId: effect.channelId,
                kind: effect.kind,
                name: effect.name,
              });
            }
            break;
          }
          case 'channel.addMember': {
            const targetId = await resolveTargetChannel(effect.channelId);
            if (targetId) {
              await channelService.addMember(targetId, effect.playerId);
            }
            break;
          }
          case 'channel.removeMember': {
            const targetId = await resolveTargetChannel(effect.channelId);
            if (targetId) {
              await channelService.removeMember(targetId, effect.playerId);
            }
            break;
          }
          case 'channel.setPermission': {
            const targetId = await resolveTargetChannel(effect.channelId);
            if (targetId) {
              await channelService.setPermission(targetId, effect.playerId, {
                ...(effect.read !== undefined ? { read: effect.read } : {}),
                ...(effect.write !== undefined ? { write: effect.write } : {}),
              });
            }
            break;
          }
          case 'channel.removePermission': {
            const targetId = await resolveTargetChannel(effect.channelId);
            if (targetId) {
              await channelService.removePermission(targetId, effect.playerId);
            }
            break;
          }
          case 'message.send': {
            const targetId = await resolveTargetChannel(effect.channelId);
            if (targetId) {
              const rendered = renderer.render(effect.blocks);
              await channelService.sendMessage(targetId, rendered);
            }
            break;
          }
          case 'timer.set':
          case 'game.ended':
            break;
        }
      } catch (error) {
        console.error(`Failed to execute ${effect.type} effect on ${platform}`, error);
      }
    }
  }

  private createWsRenderer(state: GameState): BlockRenderer {
    const names = new Map(state.players.map((p) => [p.id as string, p.name]));
    return createPlainTextRenderer((playerId) => names.get(playerId) ?? playerId);
  }

  private resolveWsChannelId(logicalId: string, gameId: string): string {
    if (logicalId === engineMainChannelId(gameId as GameState['id'])) {
      return MAIN_CHANNEL_ID;
    }
    const dmUserId = extractDmPlayerId(logicalId, gameId);
    if (dmUserId) {
      this.ensureDmChannel(dmUserId);
      return wsDmChannelId(dmUserId);
    }
    return logicalId;
  }

  private createWsChannelService(gameId: string): ChannelService {
    return {
      createChannel: (spec) => {
        const physicalId = this.resolveWsChannelId(spec.logicalId, gameId);
        if (physicalId === MAIN_CHANNEL_ID) {
          this.ensureChannel(MAIN_CHANNEL_ID, 'main', 'Town');
        } else if (spec.kind === 'dm') {
          const dmUserId = extractDmPlayerId(spec.logicalId, gameId);
          if (dmUserId) {
            this.ensureDmChannel(dmUserId);
          } else {
            this.ensureChannel(physicalId, 'dm', spec.name);
          }
        } else {
          this.ensureChannel(physicalId, spec.kind, spec.name);
        }
        return Promise.resolve(physicalId);
      },

      addMember: (channelId: PlatformChannelId, userId: PlatformUserId) => {
        this.updateChannel(channelId, (ch) => {
          if (!ch.members.includes(userId)) {
            ch.members.push(userId);
          }
        });
        return Promise.resolve();
      },

      removeMember: (channelId: PlatformChannelId, userId: PlatformUserId) => {
        this.updateChannel(channelId, (ch) => {
          const idx = ch.members.indexOf(userId);
          if (idx >= 0) {
            ch.members.splice(idx, 1);
          }
        });
        return Promise.resolve();
      },

      setPermission: (
        channelId: PlatformChannelId,
        userId: PlatformUserId,
        permissions: ChannelPermissions,
      ) => {
        this.updateChannel(channelId, (ch) => {
          const existing = ch.permissions[userId] ?? {};
          ch.permissions[userId] = {
            ...(permissions.read !== undefined
              ? { read: permissions.read }
              : existing.read !== undefined
                ? { read: existing.read }
                : {}),
            ...(permissions.write !== undefined
              ? { write: permissions.write }
              : existing.write !== undefined
                ? { write: existing.write }
                : {}),
          };
        });
        return Promise.resolve();
      },

      removePermission: (channelId: PlatformChannelId, userId: PlatformUserId) => {
        this.updateChannel(channelId, (ch) => {
          delete ch.permissions[userId];
        });
        return Promise.resolve();
      },

      sendMessage: (channelId: PlatformChannelId, payload: RenderedMessage) => {
        const channel = this.getChannel(channelId);
        if (!channel) {
          return Promise.resolve();
        }
        const message = this.persistMessage({
          channelId,
          senderId: BOT_SENDER_ID,
          senderName: BOT_SENDER_NAME,
          senderKind: 'bot',
          text: payload.content,
          ...(payload.blocks ? { blocks: payload.blocks } : {}),
        });
        this.broadcastMessage(channel, message);
        return Promise.resolve();
      },
    };
  }

  private resolveOrCreatePlayerId(token: string): string {
    const rows = this.ctx.storage.sql
      .exec('SELECT player_id FROM room_sessions WHERE token = ?', token)
      .toArray();
    const row: unknown = rows[0];
    if (row !== undefined) {
      const parsed = sessionRowSchema.safeParse(row);
      if (parsed.success) {
        return parsed.data.player_id;
      }
    }

    const playerId = `p_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`;
    this.ctx.storage.sql.exec(
      'INSERT INTO room_sessions (token, player_id) VALUES (?, ?)',
      token,
      playerId,
    );
    return playerId;
  }

  private getChannelMapping(logicalId: string): string | null {
    const rows = this.ctx.storage.sql
      .exec('SELECT platform_id FROM channel_mappings WHERE logical_id = ?', logicalId)
      .toArray();
    const row: unknown = rows[0];
    if (row === undefined) {
      return null;
    }
    const parsed = channelMappingRowSchema.safeParse(row);
    return parsed.success ? parsed.data.platform_id : null;
  }

  private setChannelMapping(logicalId: string, platformId: string): void {
    this.ctx.storage.sql.exec(
      'INSERT OR REPLACE INTO channel_mappings (logical_id, platform_id) VALUES (?, ?)',
      logicalId,
      platformId,
    );
  }

  private ensureDmChannel(playerId: string): StoredChannel {
    const id = wsDmChannelId(playerId);
    const ch = this.ensureChannel(id, 'dm', BOT_SENDER_NAME);
    if (!ch.members.includes(playerId)) {
      this.updateChannel(id, (existing) => {
        if (!existing.members.includes(playerId)) {
          existing.members.push(playerId);
        }
      });
    }
    return this.getChannel(id) ?? ch;
  }

  private ensureChannel(id: string, kind: ChannelKind, name: string): StoredChannel {
    const existing = this.getChannel(id);
    if (existing) {
      return existing;
    }

    this.ctx.storage.sql.exec(
      'INSERT OR IGNORE INTO room_channels (id, kind, name, members_json, permissions_json) VALUES (?, ?, ?, ?, ?)',
      id,
      kind,
      name,
      '[]',
      '{}',
    );
    return { id, kind, name, members: [], permissions: {} };
  }

  private getChannel(id: string): StoredChannel | null {
    const rows = this.ctx.storage.sql
      .exec(
        'SELECT id, kind, name, members_json, permissions_json FROM room_channels WHERE id = ?',
        id,
      )
      .toArray();
    const row: unknown = rows[0];
    if (row === undefined) {
      return null;
    }
    return this.parseChannelRow(row);
  }

  private listChannels(): StoredChannel[] {
    const rows = this.ctx.storage.sql
      .exec('SELECT id, kind, name, members_json, permissions_json FROM room_channels')
      .toArray();
    const channels: StoredChannel[] = [];
    for (const row of rows) {
      const parsed = this.parseChannelRow(row);
      if (parsed) {
        channels.push(parsed);
      }
    }
    return channels;
  }

  private parseChannelRow(row: unknown): StoredChannel | null {
    const rowResult = channelRowSchema.safeParse(row);
    if (!rowResult.success) {
      return null;
    }

    let members: string[] = [];
    const permissions: Record<string, ChannelPermissions> = {};
    try {
      const rawMembers: unknown = JSON.parse(rowResult.data.members_json);
      if (Array.isArray(rawMembers)) {
        members = rawMembers.filter((m): m is string => typeof m === 'string');
      }
      const rawPerms: unknown = JSON.parse(rowResult.data.permissions_json);
      if (isObj(rawPerms)) {
        for (const [key, val] of Object.entries(rawPerms)) {
          const parsedPerm = channelPermissionsSchema.safeParse(val);
          if (parsedPerm.success) {
            permissions[key] = parsedPerm.data;
          }
        }
      }
    } catch {
      return null;
    }

    return {
      id: rowResult.data.id,
      kind: rowResult.data.kind,
      name: rowResult.data.name,
      members,
      permissions,
    };
  }

  private updateChannel(id: string, mutate: (channel: StoredChannel) => void): void {
    const channel = this.getChannel(id);
    if (!channel) {
      return;
    }
    mutate(channel);
    this.ctx.storage.sql.exec(
      'UPDATE room_channels SET members_json = ?, permissions_json = ? WHERE id = ?',
      JSON.stringify(channel.members),
      JSON.stringify(channel.permissions),
      channel.id,
    );
  }

  private canReadChannel(channel: StoredChannel, playerId: string): boolean {
    const perm = channel.permissions[playerId];
    if (perm?.read !== undefined) {
      return perm.read;
    }
    if (channel.kind === 'main') {
      return true;
    }
    return channel.members.includes(playerId);
  }

  private canWriteChannel(channel: StoredChannel, playerId: string): boolean {
    const perm = channel.permissions[playerId];
    if (perm?.write !== undefined) {
      return perm.write;
    }
    return this.canReadChannel(channel, playerId);
  }

  private persistMessage(input: {
    readonly channelId: string;
    readonly senderId: string;
    readonly senderName: string;
    readonly senderKind: SenderKind;
    readonly text: string;
    readonly blocks?: readonly RenderBlock[];
  }): ChatMessageView {
    const id = crypto.randomUUID();
    const timestampMs = Date.now();
    this.ctx.storage.sql.exec(
      `INSERT INTO room_messages
        (id, channel_id, sender_id, sender_name, sender_kind, text, blocks_json, timestamp_ms)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      input.channelId,
      input.senderId,
      input.senderName,
      input.senderKind,
      input.text,
      input.blocks ? JSON.stringify(input.blocks) : null,
      timestampMs,
    );

    return {
      id,
      channelId: input.channelId,
      senderId: input.senderId,
      senderName: input.senderName,
      senderKind: input.senderKind,
      text: input.text,
      ...(input.blocks ? { blocks: input.blocks } : {}),
      timestampMs,
    };
  }

  private getChannelMessages(channelId: string): ChatMessageView[] {
    const rows = this.ctx.storage.sql
      .exec(
        `SELECT id, channel_id, sender_id, sender_name, sender_kind, text, blocks_json, timestamp_ms
         FROM room_messages
         WHERE channel_id = ?
         ORDER BY timestamp_ms ASC`,
        channelId,
      )
      .toArray();

    const messages: ChatMessageView[] = [];
    for (const row of rows) {
      const parsed = messageRowSchema.safeParse(row);
      if (!parsed.success) {
        continue;
      }
      let blocks: readonly RenderBlock[] | undefined;
      if (parsed.data.blocks_json) {
        try {
          const parsedBlocks = renderBlocksArraySchema.safeParse(
            JSON.parse(parsed.data.blocks_json),
          );
          if (parsedBlocks.success) {
            blocks = parsedBlocks.data;
          }
        } catch {
          blocks = undefined;
        }
      }
      messages.push({
        id: parsed.data.id,
        channelId: parsed.data.channel_id,
        senderId: parsed.data.sender_id,
        senderName: parsed.data.sender_name,
        senderKind: parsed.data.sender_kind,
        text: parsed.data.text,
        ...(blocks ? { blocks } : {}),
        timestampMs: parsed.data.timestamp_ms,
      });
    }
    return messages;
  }

  private sendBotReply(playerId: string, channelId: string, text: string): void {
    const requested = this.getChannel(channelId);
    const targetChannel =
      requested && this.canReadChannel(requested, playerId)
        ? requested
        : this.ensureDmChannel(playerId);
    if (targetChannel.kind === 'dm') {
      const message = this.persistMessage({
        channelId: targetChannel.id,
        senderId: BOT_SENDER_ID,
        senderName: BOT_SENDER_NAME,
        senderKind: 'bot',
        text,
      });
      this.broadcastMessage(targetChannel, message);
      return;
    }

    const ephemeralMessage: ChatMessageView = {
      id: crypto.randomUUID(),
      channelId: targetChannel.id,
      senderId: BOT_SENDER_ID,
      senderName: BOT_SENDER_NAME,
      senderKind: 'bot',
      text,
      timestampMs: Date.now(),
    };
    for (const sock of this.ctx.getWebSockets()) {
      const att = this.getAttachment(sock);
      if (att?.playerId === playerId) {
        this.sendToSocket(sock, { type: 'chat.message', message: ephemeralMessage });
      }
    }
  }

  private broadcastSystemMessage(channelId: string, text: string): void {
    const channel = this.getChannel(channelId);
    if (!channel) {
      return;
    }
    const message = this.persistMessage({
      channelId,
      senderId: BOT_SENDER_ID,
      senderName: BOT_SENDER_NAME,
      senderKind: 'system',
      text,
    });
    this.broadcastMessage(channel, message);
  }

  private broadcastMessage(channel: StoredChannel, message: ChatMessageView): void {
    for (const sock of this.ctx.getWebSockets()) {
      const att = this.getAttachment(sock);
      if (!att || !att.playerId) {
        continue;
      }
      if (this.canReadChannel(channel, att.playerId)) {
        this.sendToSocket(sock, { type: 'chat.message', message });
      }
    }
  }

  private broadcastStateToAll(): void {
    const state = this.getState();
    const onlineIds = this.getOnlinePlayerIds();
    const allChannels = this.listChannels();

    for (const sock of this.ctx.getWebSockets()) {
      const att = this.getAttachment(sock);
      if (!att || !att.playerId) {
        continue;
      }
      const projection = this.projectForPlayer(
        state,
        att.playerId,
        att.name,
        onlineIds,
        allChannels,
      );
      this.sendToSocket(sock, {
        type: 'room.state',
        self: projection.self,
        game: projection.game,
        channels: projection.channels,
      });
    }
  }

  private sendSnapshot(ws: WebSocket, session: SessionAttachment): void {
    const state = this.getState();
    const onlineIds = this.getOnlinePlayerIds();
    const allChannels = this.listChannels();
    const projection = this.projectForPlayer(
      state,
      session.playerId,
      session.name,
      onlineIds,
      allChannels,
    );

    const messages: Record<string, readonly ChatMessageView[]> = {};
    for (const ch of projection.channels) {
      messages[ch.id] = this.getChannelMessages(ch.id);
    }

    this.sendToSocket(ws, {
      type: 'room.snapshot',
      roomId: session.roomId,
      self: projection.self,
      game: projection.game,
      channels: projection.channels,
      messages,
    });
  }

  private projectForPlayer(
    state: GameState,
    playerId: string,
    name: string,
    onlineIds: ReadonlySet<string>,
    allChannels: readonly StoredChannel[],
  ): {
    readonly self: SelfPlayerView;
    readonly game: PublicGameView;
    readonly channels: readonly ChannelView[];
  } {
    const player = state.players.find((p) => p.id === playerId);
    const self: SelfPlayerView = {
      id: playerId,
      name: player?.name ?? name,
      inGame: player !== undefined,
      alive: player?.alive ?? false,
      confirmed: player?.confirmed ?? false,
      ...(player && state.phase !== 'lobby'
        ? { roleId: player.roleId, factionId: player.factionId }
        : {}),
      modIds: player ? [...player.modIds] : [],
    };

    const game: PublicGameView = {
      id: state.id,
      version: state.version,
      phase: state.phase,
      day: state.day,
      ...(state.hostId ? { hostId: state.hostId } : {}),
      players: state.players.map((p) => ({
        id: p.id,
        name: p.name,
        alive: p.alive,
        ...(p.deathReason ? { deathReason: p.deathReason } : {}),
        confirmed: p.confirmed,
        online: onlineIds.has(p.id),
      })),
      votes: state.votes.map((v) => ({
        voterId: v.voterId,
        targetId: v.targetId,
        timestampMs: v.timestampMs,
      })),
      ...(state.winners ? { winners: [...state.winners] } : {}),
      ...(state.winningFactionIds ? { winningFactionIds: [...state.winningFactionIds] } : {}),
    };

    const channels: ChannelView[] = allChannels
      .filter((ch) => this.canReadChannel(ch, playerId))
      .sort((a, b) => CHANNEL_SORT_ORDER[a.kind] - CHANNEL_SORT_ORDER[b.kind])
      .map((ch) => ({
        id: ch.id,
        kind: ch.kind,
        name: ch.name,
        canWrite: this.canWriteChannel(ch, playerId),
      }));

    return { self, game, channels };
  }

  private getOnlinePlayerIds(): Set<string> {
    const ids = new Set<string>();
    for (const sock of this.ctx.getWebSockets()) {
      const att = this.getAttachment(sock);
      if (att?.playerId) {
        ids.add(att.playerId);
      }
    }
    return ids;
  }

  private getAttachment(ws: WebSocket): SessionAttachment | null {
    const parsed = sessionAttachmentSchema.safeParse(ws.deserializeAttachment());
    return parsed.success ? parsed.data : null;
  }

  private sendToSocket(ws: WebSocket, message: ServerMessage): void {
    try {
      ws.send(JSON.stringify(message));
    } catch {
      // Ignore send failure on closed socket.
    }
  }
}

const CHANNEL_SORT_ORDER: Record<ChannelKind, number> = {
  main: 0,
  group: 1,
  dm: 2,
};

function buildCommandFeedback(input: InputEvent, stateBefore: GameState): InputDispatchResult {
  switch (input.type) {
    case 'player.join':
      return { reply: `${input.userName} joined the game.`, ephemeral: false };
    case 'player.leave':
      return { reply: `${input.userName} left the game.`, ephemeral: false };
    case 'player.confirm':
      return { reply: 'Role confirmed.', ephemeral: true };
    case 'vote.cast': {
      const targetName =
        stateBefore.players.find((p) => p.id === input.targetId)?.name ?? input.targetId;
      return { reply: `${input.userName} voted for ${targetName}.`, ephemeral: false };
    }
    case 'vote.remove':
      return { reply: `${input.userName} removed their vote.`, ephemeral: false };
    case 'vote.noLynch':
      return { reply: `${input.userName} voted for No Lynch.`, ephemeral: false };
    case 'night.action':
      return { reply: 'Night action recorded.', ephemeral: true };
    case 'night.cancel':
      return { reply: 'Night action cancelled.', ephemeral: true };
    case 'night.none':
      return { reply: 'Chose no night action.', ephemeral: true };
    default:
      return {};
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
    default:
      return null;
  }
}
