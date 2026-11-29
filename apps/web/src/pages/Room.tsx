import { useNavigate, useParams } from '@solidjs/router';
import { createEffect, createSignal, type JSX } from 'solid-js';
import { BuddyListSidebar } from '../components/BuddyListSidebar.js';
import { ChatWindow } from '../components/ChatWindow.js';
import { ShareRoomDialog } from '../components/ShareRoomDialog.js';
import { Button } from '../components/ui/button.js';
import { XpDialog } from '../components/ui/dialog.js';
import {
  getOrCreateSessionToken,
  getStoredScreenName,
  setStoredScreenName,
} from '../lib/session.js';
import { createRoomWsClient } from '../lib/ws-transport.js';

export function Room(): JSX.Element {
  const params = useParams<{ code: string }>();
  const navigate = useNavigate();
  const roomCode = () => params.code.toUpperCase();

  const ws = createRoomWsClient();
  const token = getOrCreateSessionToken();

  const [screenName, setScreenName] = createSignal(getStoredScreenName());
  const [nameInput, setNameInput] = createSignal(getStoredScreenName());
  const [shareOpen, setShareOpen] = createSignal(false);

  const needsName = () => screenName().trim().length === 0;

  createEffect(() => {
    const code = roomCode();
    const name = screenName().trim();
    if (!code || !name) {
      return;
    }
    ws.connect(code, token, name);
  });

  const handleNameSubmit = (e: Event) => {
    e.preventDefault();
    const trimmed = nameInput().trim();
    if (!trimmed) {
      return;
    }
    setStoredScreenName(trimmed);
    setScreenName(trimmed);
  };

  const handleLeaveRoom = () => {
    ws.disconnect();
    navigate('/');
  };

  return (
    <div class="flex h-screen flex-col gap-3 p-2 md:flex-row md:p-4">
      <BuddyListSidebar
        roomCode={roomCode()}
        channels={ws.channels()}
        activeChannelId={ws.activeChannelId()}
        unreadByChannel={ws.unreadByChannel()}
        game={ws.game()}
        self={ws.self()}
        onSelectChannel={ws.setActiveChannel}
        onOpenShare={() => setShareOpen(true)}
      />

      <ChatWindow
        screenName={screenName()}
        status={ws.status()}
        self={ws.self()}
        game={ws.game()}
        channels={ws.channels()}
        activeChannelId={ws.activeChannelId()}
        messagesByChannel={ws.messagesByChannel()}
        unreadByChannel={ws.unreadByChannel()}
        lastError={ws.lastError()}
        onSelectChannel={ws.setActiveChannel}
        onSendChat={ws.sendChat}
        onSendCommand={ws.sendCommand}
        onLeaveRoom={handleLeaveRoom}
      />

      <ShareRoomDialog open={shareOpen()} onOpenChange={setShareOpen} roomCode={roomCode()} />

      <XpDialog
        open={needsName()}
        onOpenChange={() => {
          // Require a screen name before entering the room.
        }}
        title={`Join Room ${roomCode()}`}
      >
        <form class="flex flex-col gap-3" onSubmit={handleNameSubmit}>
          <label class="flex flex-col gap-1">
            <span class="font-bold">Choose your Screen Name</span>
            <input
              type="text"
              class="xp-input"
              placeholder="e.g. DevinJacks"
              maxLength={32}
              value={nameInput()}
              onInput={(e) => setNameInput(e.currentTarget.value)}
              data-testid="room-name-prompt-input"
            />
          </label>
          <Button type="submit" variant="primary" data-testid="room-name-prompt-submit">
            Enter Room
          </Button>
        </form>
      </XpDialog>
    </div>
  );
}
