import { createSignal, onCleanup } from 'solid-js';

export type ChannelKind = 'main' | 'group' | 'dm';
export type SenderKind = 'player' | 'bot' | 'system';

export interface PublicPlayerView {
  readonly id: string;
  readonly name: string;
  readonly alive: boolean;
  readonly deathReason?: string;
  readonly confirmed: boolean;
  readonly online: boolean;
}

export interface SelfPlayerView {
  readonly id: string;
  readonly name: string;
  readonly inGame: boolean;
  readonly alive: boolean;
  readonly confirmed: boolean;
  readonly roleId?: string;
  readonly factionId?: string;
  readonly modIds: readonly string[];
}

export interface PublicVoteView {
  readonly voterId: string;
  readonly targetId: string;
  readonly timestampMs: number;
}

export interface PublicGameView {
  readonly id: string;
  readonly phase: string;
  readonly day: number;
  readonly hostId?: string;
  readonly players: readonly PublicPlayerView[];
  readonly votes: readonly PublicVoteView[];
  readonly winners?: readonly string[];
  readonly winningFactionIds?: readonly string[];
}

export interface ChannelView {
  readonly id: string;
  readonly kind: ChannelKind;
  readonly name: string;
  readonly canWrite: boolean;
}

export interface ChatMessageView {
  readonly id: string;
  readonly channelId: string;
  readonly senderId: string;
  readonly senderName: string;
  readonly senderKind: SenderKind;
  readonly text: string;
  readonly timestampMs: number;
}

type ServerMessage =
  | {
      readonly type: 'room.snapshot';
      readonly roomId: string;
      readonly self: SelfPlayerView;
      readonly game: PublicGameView;
      readonly channels: readonly ChannelView[];
      readonly messages: Readonly<Record<string, readonly ChatMessageView[]>>;
    }
  | {
      readonly type: 'room.state';
      readonly self: SelfPlayerView;
      readonly game: PublicGameView;
      readonly channels: readonly ChannelView[];
    }
  | {
      readonly type: 'chat.message';
      readonly message: ChatMessageView;
    }
  | {
      readonly type: 'error';
      readonly code: string;
      readonly message: string;
    }
  | {
      readonly type: 'pong';
    };

export type ConnectionStatus = 'connecting' | 'connected' | 'disconnected';

export interface RoomWsClient {
  readonly status: () => ConnectionStatus;
  readonly self: () => SelfPlayerView | null;
  readonly game: () => PublicGameView | null;
  readonly channels: () => readonly ChannelView[];
  readonly messagesByChannel: () => Readonly<Record<string, readonly ChatMessageView[]>>;
  readonly unreadByChannel: () => Readonly<Record<string, number>>;
  readonly lastError: () => string | null;
  readonly connect: (roomId: string, token: string, name: string) => void;
  readonly disconnect: () => void;
  readonly sendChat: (channelId: string, text: string) => void;
  readonly markChannelRead: (channelId: string) => void;
  readonly setActiveChannel: (channelId: string) => void;
}

export function createRoomWsClient(): RoomWsClient {
  const [status, setStatus] = createSignal<ConnectionStatus>('disconnected');
  const [self, setSelf] = createSignal<SelfPlayerView | null>(null);
  const [game, setGame] = createSignal<PublicGameView | null>(null);
  const [channels, setChannels] = createSignal<readonly ChannelView[]>([]);
  const [messagesByChannel, setMessagesByChannel] = createSignal<
    Readonly<Record<string, readonly ChatMessageView[]>>
  >({});
  const [unreadByChannel, setUnreadByChannel] = createSignal<Readonly<Record<string, number>>>({});
  const [lastError, setLastError] = createSignal<string | null>(null);

  let socket: WebSocket | null = null;
  let reconnectTimer: number | undefined;
  let activeChannelId = 'main';
  let currentParams: { roomId: string; token: string; name: string } | null = null;
  let intentionalClose = false;

  const clearReconnect = () => {
    if (reconnectTimer !== undefined) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = undefined;
    }
  };

  const openSocket = (roomId: string, token: string, name: string) => {
    clearReconnect();
    if (socket) {
      intentionalClose = true;
      socket.close();
      socket = null;
    }

    intentionalClose = false;
    setStatus('connecting');
    setLastError(null);

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws/${encodeURIComponent(roomId)}`;
    const ws = new WebSocket(wsUrl);
    socket = ws;

    ws.addEventListener('open', () => {
      setStatus('connected');
      ws.send(JSON.stringify({ type: 'auth', token, name }));
    });

    ws.addEventListener('message', (event) => {
      if (typeof event.data !== 'string') {
        return;
      }
      let parsed: ServerMessage;
      try {
        parsed = JSON.parse(event.data) as ServerMessage;
      } catch {
        return;
      }

      switch (parsed.type) {
        case 'room.snapshot':
          setSelf(parsed.self);
          setGame(parsed.game);
          setChannels(parsed.channels);
          setMessagesByChannel(parsed.messages);
          setUnreadByChannel({});
          break;
        case 'room.state':
          setSelf(parsed.self);
          setGame(parsed.game);
          setChannels(parsed.channels);
          break;
        case 'chat.message': {
          const msg = parsed.message;
          setMessagesByChannel((prev) => {
            const list = prev[msg.channelId] ?? [];
            if (list.some((existing) => existing.id === msg.id)) {
              return prev;
            }
            return { ...prev, [msg.channelId]: [...list, msg] };
          });
          if (msg.channelId !== activeChannelId) {
            setUnreadByChannel((prev) => ({
              ...prev,
              [msg.channelId]: (prev[msg.channelId] ?? 0) + 1,
            }));
          }
          break;
        }
        case 'error':
          setLastError(parsed.message);
          break;
        case 'pong':
          break;
      }
    });

    ws.addEventListener('close', () => {
      setStatus('disconnected');
      if (!intentionalClose && currentParams) {
        const params = currentParams;
        reconnectTimer = window.setTimeout(() => {
          openSocket(params.roomId, params.token, params.name);
        }, 1500);
      }
    });
  };

  const connect = (roomId: string, token: string, name: string) => {
    currentParams = { roomId, token, name };
    openSocket(roomId, token, name);
  };

  const disconnect = () => {
    intentionalClose = true;
    currentParams = null;
    clearReconnect();
    if (socket) {
      socket.close();
      socket = null;
    }
    setStatus('disconnected');
  };

  const sendChat = (channelId: string, text: string) => {
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      setLastError('Not connected to room.');
      return;
    }
    const trimmed = text.trim();
    if (!trimmed) {
      return;
    }
    setLastError(null);
    socket.send(JSON.stringify({ type: 'chat.send', channelId, text: trimmed }));
  };

  const markChannelRead = (channelId: string) => {
    setUnreadByChannel((prev) => {
      if (!prev[channelId]) {
        return prev;
      }
      const next = { ...prev };
      delete next[channelId];
      return next;
    });
  };

  const setActiveChannel = (channelId: string) => {
    activeChannelId = channelId;
    markChannelRead(channelId);
  };

  onCleanup(() => {
    disconnect();
  });

  return {
    status,
    self,
    game,
    channels,
    messagesByChannel,
    unreadByChannel,
    lastError,
    connect,
    disconnect,
    sendChat,
    markChannelRead,
    setActiveChannel,
  };
}
