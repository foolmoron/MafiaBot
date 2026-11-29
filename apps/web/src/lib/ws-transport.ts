import {
  serverMessageSchema,
  type ChannelView,
  type ChatMessageView,
  type ClientMessage,
  type InputCommand,
  type PublicGameView,
  type SelfPlayerView,
} from '@mafiabot/platform-core';
import { createSignal, onCleanup } from 'solid-js';
import {
  applyServerMessage,
  createInitialRoomState,
  selectChannel,
  setConnectionStatus,
  setRoomError,
  type ConnectionStatus,
  type RoomState,
} from './room-store.js';

export interface RoomWsClient {
  readonly status: () => ConnectionStatus;
  readonly self: () => SelfPlayerView | null;
  readonly game: () => PublicGameView | null;
  readonly channels: () => readonly ChannelView[];
  readonly activeChannelId: () => string;
  readonly messagesByChannel: () => Readonly<Record<string, readonly ChatMessageView[]>>;
  readonly unreadByChannel: () => Readonly<Record<string, number>>;
  readonly lastError: () => string | null;
  readonly connect: (roomId: string, token: string, name: string) => void;
  readonly disconnect: () => void;
  readonly sendChat: (channelId: string, text: string) => void;
  readonly sendCommand: (channelId: string, command: InputCommand) => void;
  readonly setActiveChannel: (channelId: string) => void;
}

export function createRoomWsClient(): RoomWsClient {
  const [state, setState] = createSignal<RoomState>(createInitialRoomState());

  let socket: WebSocket | null = null;
  let reconnectTimer: number | undefined;
  let currentParams: { roomId: string; token: string; name: string } | null = null;
  let intentionalClose = false;

  const clearReconnect = () => {
    if (reconnectTimer !== undefined) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = undefined;
    }
  };

  const sendPayload = (payload: ClientMessage) => {
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      setState((prev) => setRoomError(prev, 'Not connected to room.'));
      return;
    }
    setState((prev) => setRoomError(prev, null));
    socket.send(JSON.stringify(payload));
  };

  const openSocket = (roomId: string, token: string, name: string) => {
    clearReconnect();
    const prevSocket = socket;
    socket = null;
    if (prevSocket) {
      intentionalClose = true;
      prevSocket.close();
    }

    intentionalClose = false;
    setState((prev) => setRoomError(setConnectionStatus(prev, 'connecting'), null));

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws/${encodeURIComponent(roomId)}`;
    const ws = new WebSocket(wsUrl);
    socket = ws;

    ws.addEventListener('open', () => {
      if (socket !== ws) {
        return;
      }
      setState((prev) => setConnectionStatus(prev, 'connected'));
      const authMsg: ClientMessage = { type: 'auth', token, name };
      ws.send(JSON.stringify(authMsg));
    });

    ws.addEventListener('message', (event) => {
      if (socket !== ws || typeof event.data !== 'string') {
        return;
      }
      let json: unknown;
      try {
        json = JSON.parse(event.data);
      } catch {
        return;
      }
      const parsed = serverMessageSchema.safeParse(json);
      if (!parsed.success) {
        return;
      }
      setState((prev) => applyServerMessage(prev, parsed.data));
    });

    ws.addEventListener('close', () => {
      if (socket !== ws) {
        return;
      }
      socket = null;
      setState((prev) => setConnectionStatus(prev, 'disconnected'));
      if (!intentionalClose && currentParams) {
        const params = currentParams;
        reconnectTimer = window.setTimeout(() => {
          openSocket(params.roomId, params.token, params.name);
        }, 1500);
      }
    });
  };

  const connect = (roomId: string, token: string, name: string) => {
    const isNewRoom = currentParams !== null && currentParams.roomId !== roomId;
    currentParams = { roomId, token, name };
    if (isNewRoom) {
      setState(createInitialRoomState());
    }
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
    setState((prev) => setConnectionStatus(prev, 'disconnected'));
  };

  const sendChat = (channelId: string, text: string) => {
    const trimmed = text.trim();
    if (!trimmed) {
      return;
    }
    sendPayload({ type: 'chat.send', channelId, text: trimmed });
  };

  const sendCommand = (channelId: string, command: InputCommand) => {
    sendPayload({ type: 'command', channelId, command });
  };

  const setActiveChannel = (channelId: string) => {
    setState((prev) => selectChannel(prev, channelId));
  };

  onCleanup(() => {
    disconnect();
  });

  return {
    status: () => state().status,
    self: () => state().self,
    game: () => state().game,
    channels: () => state().channels,
    activeChannelId: () => state().activeChannelId,
    messagesByChannel: () => state().messagesByChannel,
    unreadByChannel: () => state().unreadByChannel,
    lastError: () => state().lastError,
    connect,
    disconnect,
    sendChat,
    sendCommand,
    setActiveChannel,
  };
}
