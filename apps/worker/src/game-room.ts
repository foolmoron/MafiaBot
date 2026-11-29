import { DurableObject } from 'cloudflare:workers';
import {
  createGameRoom,
  defaultRegistry,
  gameStateSchema,
  reduce,
  type ChannelId,
  type EngineEvent,
  type FactionId,
  type GameEffect,
  type GameState,
  type MessageBlock,
  type PlayerId,
  type RoleAssignment,
  type RoleId,
} from '@mafiabot/engine';
import type { InputEvent } from '@mafiabot/platform-core';
import { hasProp, isObj } from '@mafiabot/utils';
import { z } from 'zod';
import { parseSlashCommand } from './command-parser.js';
import {
  CHANNEL_KINDS,
  SENDER_KINDS,
  clientMessageSchema,
  type ChannelKind,
  type ChannelView,
  type ChatMessageView,
  type ClientCommand,
  type PublicGameView,
  type SelfPlayerView,
  type SenderKind,
  type ServerMessage,
} from './ws-protocol.js';

const stateRowSchema = z.object({
  state: z.string(),
});

const channelPermissionSchema = z.object({
  read: z.boolean().optional(),
  write: z.boolean().optional(),
});

type ChannelPermission = z.infer<typeof channelPermissionSchema>;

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
});

type SessionAttachment = z.infer<typeof sessionAttachmentSchema>;

interface StoredChannel {
  readonly id: string;
  readonly kind: ChannelKind;
  readonly name: string;
  readonly members: string[];
  readonly permissions: Record<string, ChannelPermission>;
}

const MAIN_CHANNEL_ID = 'main';
const BOT_SENDER_ID = 'mafiabot';
const BOT_SENDER_NAME = 'MafiaBot';

function dmChannelId(playerId: string): string {
  return `dm:${playerId}`;
}

function renderBlocksToText(blocks: readonly MessageBlock[]): string {
  const lines: string[] = [];
  for (const block of blocks) {
    switch (block.type) {
      case 'heading':
        lines.push(block.text);
        break;
      case 'paragraph':
        lines.push(
          block.inlines
            .map((inline) => {
              switch (inline.type) {
                case 'text':
                case 'bold':
                case 'italic':
                case 'code':
                  return inline.text;
                case 'mention':
                  return `@${inline.playerId}`;
                case 'lineBreak':
                  return '\n';
              }
            })
            .join(''),
        );
        break;
      case 'list':
        for (const item of block.items) {
          lines.push(
            `• ${item
              .map((inline) => {
                switch (inline.type) {
                  case 'text':
                  case 'bold':
                  case 'italic':
                  case 'code':
                    return inline.text;
                  case 'mention':
                    return `@${inline.playerId}`;
                  case 'lineBreak':
                    return ' ';
                }
              })
              .join('')}`,
          );
        }
        break;
      case 'divider':
        lines.push('---');
        break;
    }
  }
  return lines.join('\n').trim() || '(announcement)';
}

function buildDefaultAssignments(state: GameState): readonly RoleAssignment[] {
  const players = [...state.players];
  for (let i = players.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = players[i];
    const swap = players[j];
    if (tmp && swap) {
      players[i] = swap;
      players[j] = tmp;
    }
  }

  const mafiaCount = players.length >= 6 ? 2 : 1;
  const assignments: RoleAssignment[] = [];

  for (let i = 0; i < players.length; i++) {
    const player = players[i];
    if (!player) {
      continue;
    }

    if (i < mafiaCount) {
      assignments.push({
        playerId: player.id,
        factionId: 'mafia' as FactionId,
        roleId: 'mafioso' as RoleId,
      });
    } else if (i === mafiaCount && players.length >= 4) {
      assignments.push({
        playerId: player.id,
        factionId: 'town' as FactionId,
        roleId: 'doctor' as RoleId,
      });
    } else if (i === mafiaCount + 1 && players.length >= 5) {
      assignments.push({
        playerId: player.id,
        factionId: 'town' as FactionId,
        roleId: 'cop' as RoleId,
      });
    } else {
      assignments.push({
        playerId: player.id,
        factionId: 'town' as FactionId,
        roleId: 'villager' as RoleId,
      });
    }
  }

  return assignments;
}

export class GameRoom extends DurableObject {
  constructor(ctx: DurableObjectState, env: Cloudflare.Env) {
    super(ctx, env);
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS room_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        state TEXT NOT NULL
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
    `);
    this.ensureChannel(MAIN_CHANNEL_ID, 'main', 'Town');
  }

  override fetch(request: Request): Response {
    const upgradeHeader = request.headers.get('Upgrade');
    if (upgradeHeader?.toLowerCase() !== 'websocket') {
      return new Response('Expected WebSocket upgrade', { status: 426 });
    }

    const url = new URL(request.url);
    const roomId = url.searchParams.get('roomId') ?? this.ctx.id.toString();

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];

    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({
      playerId: '',
      name: '',
      roomId,
    } satisfies SessionAttachment);

    return new Response(null, { status: 101, webSocket: client });
  }

  override webSocketMessage(ws: WebSocket, rawMessage: string | ArrayBuffer): void {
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
    if (msg.type === 'ping') {
      this.sendToSocket(ws, { type: 'pong' });
      return;
    }

    const currentAttachment = this.getAttachment(ws);

    if (msg.type === 'auth') {
      const nextAttachment: SessionAttachment = {
        playerId: msg.token,
        name: msg.name,
        roomId: currentAttachment?.roomId ?? this.ctx.id.toString(),
      };
      ws.serializeAttachment(nextAttachment);
      this.ensureDmChannel(msg.token);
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

    if (msg.type === 'chat.send') {
      this.handleChatSend(ws, currentAttachment, msg.channelId, msg.text);
      return;
    }

    this.handleClientCommand(ws, currentAttachment, msg.channelId ?? MAIN_CHANNEL_ID, msg.command);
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

    const result = this.applyEngineEvent(current, engineEvent);
    return { handled: true, ...result };
  }

  private applyEngineEvent(
    current: GameState,
    engineEvent: EngineEvent,
  ): { state: GameState; effects: readonly GameEffect[] } {
    const result = reduce(current, engineEvent, defaultRegistry, {
      nextRandomInt: (max) => Math.floor(Math.random() * max),
    });

    this.ctx.storage.sql.exec(
      'UPDATE room_state SET state = ? WHERE id = 1',
      JSON.stringify(result.state),
    );

    this.applyEffects(result.effects);
    return result;
  }

  private handleChatSend(
    ws: WebSocket,
    session: SessionAttachment,
    channelId: string,
    text: string,
  ): void {
    const state = this.getState();
    const parsedCmd = parseSlashCommand(text, state.players);

    if (parsedCmd.kind === 'error') {
      this.sendBotReply(session.playerId, channelId, parsedCmd.message);
      return;
    }

    if (parsedCmd.kind === 'command') {
      this.handleClientCommand(ws, session, channelId, parsedCmd.command);
      return;
    }

    const channel = this.getChannel(channelId);
    if (!channel || !this.canReadChannel(channel, session.playerId)) {
      this.sendToSocket(ws, {
        type: 'error',
        code: 'CHANNEL_FORBIDDEN',
        message: 'You do not have access to this channel.',
      });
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

  private handleClientCommand(
    ws: WebSocket,
    session: SessionAttachment,
    channelId: string,
    command: ClientCommand,
  ): void {
    const now = Date.now();
    const state = this.getState();
    const playerId = session.playerId as PlayerId;

    switch (command.type) {
      case 'info.help': {
        this.sendBotReply(
          session.playerId,
          channelId,
          'Commands: /join, /leave, /start, /confirm, /vote <player>, /unvote, /nolynch, /action <player>, /cancel, /none, /players, /votes, /role, /help',
        );
        return;
      }
      case 'info.players': {
        if (state.players.length === 0) {
          this.sendBotReply(session.playerId, channelId, 'No players have joined the game yet.');
          return;
        }
        const list = state.players
          .map((p) => `${p.name} (${p.alive ? 'alive' : 'dead'})`)
          .join(', ');
        this.sendBotReply(session.playerId, channelId, `Players: ${list}`);
        return;
      }
      case 'info.votes': {
        if (state.votes.length === 0) {
          this.sendBotReply(session.playerId, channelId, 'No votes cast yet.');
          return;
        }
        const summary = state.votes
          .map((v) => {
            const voter = state.players.find((p) => p.id === v.voterId)?.name ?? v.voterId;
            const target =
              v.targetId === 'NO_LYNCH'
                ? 'No Lynch'
                : (state.players.find((p) => p.id === v.targetId)?.name ?? v.targetId);
            return `${voter} → ${target}`;
          })
          .join(' | ');
        this.sendBotReply(session.playerId, channelId, `Votes: ${summary}`);
        return;
      }
      case 'info.role': {
        const player = state.players.find((p) => p.id === playerId);
        const dmId = dmChannelId(session.playerId);
        if (!player) {
          this.sendBotReply(session.playerId, dmId, 'You are not in the game yet. Type /join.');
          return;
        }
        if (state.phase === 'lobby') {
          this.sendBotReply(
            session.playerId,
            dmId,
            'Roles have not been assigned yet. Wait for /start.',
          );
          return;
        }
        this.sendBotReply(
          session.playerId,
          dmId,
          `Your role: ${player.roleId} (Faction: ${player.factionId})`,
        );
        return;
      }
      case 'game.start': {
        if (state.phase !== 'lobby') {
          this.sendBotReply(session.playerId, channelId, 'Game has already started.');
          return;
        }
        if (state.players.length < 2) {
          this.sendBotReply(
            session.playerId,
            channelId,
            'Need at least 2 players to start. Have players type /join first.',
          );
          return;
        }
        const assignments = buildDefaultAssignments(state);
        const result = this.applyEngineEvent(state, {
          type: 'game.start',
          assignments,
          requireConfirm: false,
          timestampMs: now,
        });
        this.notifyAssignedRoles(result.state);
        this.broadcastStateToAll();
        return;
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
        const engineEvent = clientCommandToEngineEvent(command, playerId, session.name, now);
        if (!engineEvent) {
          this.sendToSocket(ws, {
            type: 'error',
            code: 'UNSUPPORTED_COMMAND',
            message: 'Unsupported command',
          });
          return;
        }
        this.applyEngineEvent(state, engineEvent);
        if (command.type === 'player.join') {
          this.broadcastSystemMessage(MAIN_CHANNEL_ID, `${session.name} joined the game.`);
        } else if (command.type === 'player.leave') {
          this.broadcastSystemMessage(MAIN_CHANNEL_ID, `${session.name} left the game.`);
        } else if (command.type === 'vote.cast') {
          const targetName =
            state.players.find((p) => p.id === command.targetId)?.name ?? command.targetId;
          this.broadcastSystemMessage(MAIN_CHANNEL_ID, `${session.name} voted for ${targetName}.`);
        } else if (command.type === 'vote.remove') {
          this.broadcastSystemMessage(MAIN_CHANNEL_ID, `${session.name} removed their vote.`);
        } else if (command.type === 'vote.noLynch') {
          this.broadcastSystemMessage(MAIN_CHANNEL_ID, `${session.name} voted for No Lynch.`);
        } else if (command.type === 'night.action') {
          this.sendBotReply(
            session.playerId,
            dmChannelId(session.playerId),
            'Night action recorded.',
          );
        } else if (command.type === 'night.cancel') {
          this.sendBotReply(
            session.playerId,
            dmChannelId(session.playerId),
            'Night action cancelled.',
          );
        } else if (command.type === 'night.none') {
          this.sendBotReply(
            session.playerId,
            dmChannelId(session.playerId),
            'Chose no night action.',
          );
        }
        this.broadcastStateToAll();
      }
    }
  }

  private notifyAssignedRoles(state: GameState): void {
    for (const player of state.players) {
      const dmId = dmChannelId(player.id);
      this.ensureDmChannel(player.id);
      this.sendBotReply(
        player.id,
        dmId,
        `Game started! You are ${player.roleId} (${player.factionId}). Use /action <player> here at night.`,
      );
    }
    this.broadcastSystemMessage(
      MAIN_CHANNEL_ID,
      `Game started! Phase: ${state.phase} (Day ${state.day}). Check your MafiaBot DM for your role.`,
    );
  }

  private applyEffects(effects: readonly GameEffect[]): void {
    for (const effect of effects) {
      switch (effect.type) {
        case 'channel.create':
          this.ensureChannel(effect.channelId, effect.kind, effect.name);
          break;
        case 'channel.addMember':
          this.updateChannel(effect.channelId, (ch) => {
            if (!ch.members.includes(effect.playerId)) {
              ch.members.push(effect.playerId);
            }
          });
          break;
        case 'channel.removeMember':
          this.updateChannel(effect.channelId, (ch) => {
            const idx = ch.members.indexOf(effect.playerId);
            if (idx >= 0) {
              ch.members.splice(idx, 1);
            }
          });
          break;
        case 'channel.setPermission':
          this.updateChannel(effect.channelId, (ch) => {
            const existing = ch.permissions[effect.playerId] ?? {};
            ch.permissions[effect.playerId] = {
              read: effect.read ?? existing.read,
              write: effect.write ?? existing.write,
            };
          });
          break;
        case 'channel.removePermission':
          this.updateChannel(effect.channelId, (ch) => {
            delete ch.permissions[effect.playerId];
          });
          break;
        case 'message.send': {
          const channel = this.getChannel(effect.channelId);
          if (!channel) {
            break;
          }
          const message = this.persistMessage({
            channelId: effect.channelId,
            senderId: BOT_SENDER_ID,
            senderName: BOT_SENDER_NAME,
            senderKind: 'bot',
            text: renderBlocksToText(effect.blocks),
            blocks: effect.blocks,
          });
          this.broadcastMessage(channel, message);
          break;
        }
        case 'timer.set':
        case 'game.ended':
          break;
      }
    }
  }

  private ensureDmChannel(playerId: string): StoredChannel {
    const id = dmChannelId(playerId);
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
    let permissions: Record<string, ChannelPermission> = {};
    try {
      const rawMembers: unknown = JSON.parse(rowResult.data.members_json);
      if (Array.isArray(rawMembers)) {
        members = rawMembers.filter((m): m is string => typeof m === 'string');
      }
      const rawPerms: unknown = JSON.parse(rowResult.data.permissions_json);
      if (isObj(rawPerms)) {
        for (const [key, val] of Object.entries(rawPerms)) {
          const parsedPerm = channelPermissionSchema.safeParse(val);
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
    readonly blocks?: readonly MessageBlock[];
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
      let blocks: readonly MessageBlock[] | undefined;
      if (parsed.data.blocks_json) {
        try {
          const parsedBlocks: unknown = JSON.parse(parsed.data.blocks_json);
          if (Array.isArray(parsedBlocks)) {
            blocks = parsedBlocks as readonly MessageBlock[];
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
    const targetChannel = this.getChannel(channelId) ?? this.ensureDmChannel(playerId);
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
      .sort((a, b) => channelSortOrder(a.kind) - channelSortOrder(b.kind))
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
    const raw: unknown = ws.deserializeAttachment();
    if (!isObj(raw) || !hasProp(raw, 'playerId', 'string')) {
      return null;
    }
    const parsed = sessionAttachmentSchema.safeParse(raw);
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

function channelSortOrder(kind: ChannelKind): number {
  switch (kind) {
    case 'main':
      return 0;
    case 'group':
      return 1;
    case 'dm':
      return 2;
  }
}

function clientCommandToEngineEvent(
  command: ClientCommand,
  playerId: PlayerId,
  name: string,
  timestampMs: number,
): EngineEvent | null {
  switch (command.type) {
    case 'player.join':
      return { type: 'player.join', playerId, name, timestampMs };
    case 'player.leave':
      return { type: 'player.leave', playerId, timestampMs };
    case 'player.confirm':
      return { type: 'player.confirm', playerId, timestampMs };
    case 'vote.cast':
      return {
        type: 'vote.cast',
        voterId: playerId,
        targetId: command.targetId as PlayerId,
        timestampMs,
      };
    case 'vote.remove':
      return { type: 'vote.remove', voterId: playerId, timestampMs };
    case 'vote.noLynch':
      return { type: 'vote.cast', voterId: playerId, targetId: 'NO_LYNCH', timestampMs };
    case 'night.action':
      return {
        type: 'night.action',
        actorId: playerId,
        targetIds: command.targetIds.map((id) => id as PlayerId),
        timestampMs,
      };
    case 'night.cancel':
      return { type: 'night.cancel', actorId: playerId, timestampMs };
    case 'night.none':
      return { type: 'night.none', actorId: playerId, timestampMs };
    case 'game.start':
    case 'info.players':
    case 'info.votes':
    case 'info.role':
    case 'info.help':
      return null;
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
    default: {
      const _: never = input;
      return _;
    }
  }
}

export type { ChannelId };
