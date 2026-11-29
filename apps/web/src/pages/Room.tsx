import { useNavigate, useParams } from '@solidjs/router';
import { createEffect, createMemo, createSignal, For, Show, type JSX } from 'solid-js';
import { ShareRoomDialog } from '../components/ShareRoomDialog.js';
import { Button } from '../components/ui/button.js';
import { XpDialog } from '../components/ui/dialog.js';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs.js';
import {
  getOrCreateSessionToken,
  getStoredScreenName,
  setStoredScreenName,
} from '../lib/session.js';
import { createRoomWsClient, type ChatMessageView } from '../lib/ws-client.js';

function formatTime(timestampMs: number): string {
  const date = new Date(timestampMs);
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function Room(): JSX.Element {
  const params = useParams<{ code: string }>();
  const navigate = useNavigate();
  const roomCode = () => params.code.toUpperCase();

  const ws = createRoomWsClient();
  const token = getOrCreateSessionToken();

  const [screenName, setScreenName] = createSignal(getStoredScreenName());
  const [nameInput, setNameInput] = createSignal(getStoredScreenName());
  const [activeChannelId, setActiveChannelId] = createSignal('main');
  const [draft, setDraft] = createSignal('');
  const [shareOpen, setShareOpen] = createSignal(false);

  let chatScrollRef: HTMLDivElement | undefined;

  const needsName = () => screenName().trim().length === 0;

  createEffect(() => {
    const code = roomCode();
    const name = screenName().trim();
    if (!code || !name) {
      return;
    }
    ws.connect(code, token, name);
  });

  createEffect(() => {
    const list = ws.channels();
    if (list.length === 0) {
      return;
    }
    if (!list.some((ch) => ch.id === activeChannelId())) {
      const first = list[0];
      if (first) {
        setActiveChannelId(first.id);
        ws.setActiveChannel(first.id);
      }
    }
  });

  const activeChannel = createMemo(() => ws.channels().find((ch) => ch.id === activeChannelId()));

  const activeMessages = createMemo<readonly ChatMessageView[]>(
    () => ws.messagesByChannel()[activeChannelId()] ?? [],
  );

  createEffect(() => {
    // Batch auto-scroll into the next animation frame to avoid forced synchronous reflow
    if (activeMessages().length > 0 && chatScrollRef) {
      const el = chatScrollRef;
      window.requestAnimationFrame(() => {
        el.scrollTop = el.scrollHeight;
      });
    }
  });

  const voteCounts = createMemo(() => {
    const counts = new Map<string, number>();
    const g = ws.game();
    if (!g) {
      return counts;
    }
    for (const v of g.votes) {
      counts.set(v.targetId, (counts.get(v.targetId) ?? 0) + 1);
    }
    return counts;
  });

  const handleSelectChannel = (channelId: string) => {
    setActiveChannelId(channelId);
    ws.setActiveChannel(channelId);
  };

  const handleSend = (e?: Event) => {
    e?.preventDefault();
    const text = draft().trim();
    if (!text) {
      return;
    }
    ws.sendChat(activeChannelId(), text);
    setDraft('');
  };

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

  const senderClass = (msg: ChatMessageView): string => {
    if (msg.senderKind === 'bot') {
      return 'font-bold text-[#6b21a8]';
    }
    if (msg.senderKind === 'system') {
      return 'font-bold text-[#0f766e]';
    }
    if (msg.senderId === ws.self()?.id) {
      return 'font-bold text-[#0000cc]';
    }
    return 'font-bold text-[#cc0000]';
  };

  const aliveCount = () => ws.game()?.players.filter((p) => p.alive).length ?? 0;

  return (
    <div class="flex h-screen flex-col gap-3 p-2 md:flex-row md:p-4">
      {/* AIM Buddy List Sidebar */}
      <aside
        class="xp-window w-full shrink-0 md:w-60"
        aria-label="Buddy List"
        data-testid="buddy-list"
      >
        <div class="xp-titlebar">
          <span>Buddy List — {roomCode()}</span>
          <Button
            onClick={() => setShareOpen(true)}
            class="px-2 py-0.5 text-[11px]"
            data-testid="share-btn"
          >
            Share / QR
          </Button>
        </div>

        <div class="flex flex-1 flex-col gap-2 overflow-y-auto p-2">
          <div class="xp-inset flex flex-col gap-1 p-2">
            <div class="border-b border-[#d4d0c8] pb-1 text-[11px] font-bold text-[#003c74]">
              Channels
            </div>
            <For each={ws.channels()}>
              {(ch) => {
                const unread = () => ws.unreadByChannel()[ch.id] ?? 0;
                return (
                  <button
                    type="button"
                    class={`flex items-center justify-between rounded-sm px-2 py-1 text-left text-xs ${
                      activeChannelId() === ch.id
                        ? 'bg-[#316ac5] font-bold text-white'
                        : 'hover:bg-[#ece9d8]'
                    }`}
                    onClick={() => handleSelectChannel(ch.id)}
                    data-testid={`channel-btn-${ch.id}`}
                  >
                    <span>
                      {ch.kind === 'dm' ? 'DM: ' : '#'}
                      {ch.name}
                    </span>
                    <Show when={unread() > 0}>
                      <span class="rounded-full bg-[#d93821] px-1.5 text-[10px] font-bold text-white">
                        {unread()}
                      </span>
                    </Show>
                  </button>
                );
              }}
            </For>
          </div>

          <div class="xp-inset flex flex-1 flex-col gap-1 overflow-y-auto p-2">
            <div class="border-b border-[#d4d0c8] pb-1 text-[11px] font-bold text-[#003c74]">
              Players ({ws.game()?.players.length ?? 0})
            </div>
            <Show
              when={(ws.game()?.players.length ?? 0) > 0}
              fallback={
                <div class="py-1 text-[11px] italic text-[#666]">
                  No players yet. Type /join to enter.
                </div>
              }
            >
              <For each={ws.game()?.players ?? []}>
                {(player) => {
                  const votes = () => voteCounts().get(player.id) ?? 0;
                  return (
                    <div
                      class="flex items-center justify-between gap-1 text-xs"
                      data-testid={`player-row-${player.name}`}
                    >
                      <span class="flex items-center gap-1.5 truncate">
                        <span
                          class={`inline-block size-2  rounded-full ${
                            !player.alive
                              ? 'bg-[#888]'
                              : player.online
                                ? 'bg-[#22c55e]'
                                : 'bg-[#eab308]'
                          }`}
                        />
                        <span class={player.alive ? '' : 'text-[#777] line-through'}>
                          {player.name}
                        </span>
                      </span>
                      <Show when={votes() > 0}>
                        <span class="rounded-sm bg-[#ffe4b5] px-1 text-[10px] font-bold text-[#8b4513]">
                          {votes()}v
                        </span>
                      </Show>
                    </div>
                  );
                }}
              </For>
            </Show>
          </div>

          <Show when={ws.self()?.roleId}>
            <div class="xp-outset p-2 text-[11px]" data-testid="self-role-card">
              <div class="font-bold text-[#003c74]">Your Role</div>
              <div>
                <span class="font-bold capitalize">{ws.self()?.roleId}</span>{' '}
                <span class="text-[#555]">({ws.self()?.factionId})</span>
              </div>
            </div>
          </Show>
        </div>
      </aside>

      {/* AIM Instant Message Window */}
      <main class="xp-window flex-1" aria-label="Instant Message">
        <div class="xp-titlebar">
          <span>
            {screenName() || 'Guest'} : {activeChannel()?.name ?? 'Town'} — Instant Message
          </span>
          <Button variant="danger" onClick={handleLeaveRoom} class="px-2 py-0.5 text-[11px]">
            Sign Off
          </Button>
        </div>

        {/* Status Bar */}
        <div class="flex flex-wrap items-center justify-between gap-2 border-b border-[#aca899] bg-[#f6f4ec] px-3 py-1 text-[11px]">
          <div class="flex items-center gap-3">
            <span>
              <strong>Phase:</strong>{' '}
              <span data-testid="game-phase">{ws.game()?.phase ?? 'lobby'}</span>
            </span>
            <Show when={(ws.game()?.day ?? 0) > 0}>
              <span>
                <strong>Day:</strong> {ws.game()?.day}
              </span>
            </Show>
            <span>
              <strong>Alive:</strong> {aliveCount()}
            </span>
          </div>
          <span
            class={
              ws.status() === 'connected' ? 'font-bold text-green-700' : 'font-bold text-amber-700'
            }
            data-testid="connection-status"
          >
            {ws.status()}
          </span>
        </div>

        {/* Channel Tabs */}
        <Tabs
          value={activeChannelId()}
          onChange={handleSelectChannel}
          class="flex min-h-0 flex-1 flex-col"
        >
          <TabsList>
            <For each={ws.channels()}>
              {(ch) => {
                const unread = () => ws.unreadByChannel()[ch.id] ?? 0;
                return (
                  <TabsTrigger value={ch.id} data-testid={`tab-${ch.id}`}>
                    <span>{ch.name}</span>
                    <Show when={unread() > 0}>
                      <span class="rounded-full bg-[#d93821] px-1.5 text-[10px] text-white">
                        {unread()}
                      </span>
                    </Show>
                  </TabsTrigger>
                );
              }}
            </For>
          </TabsList>

          <For each={ws.channels()}>
            {(ch) => (
              <TabsContent value={ch.id} class="flex min-h-0 flex-1 flex-col p-2">
                <div
                  ref={(el) => {
                    if (ch.id === activeChannelId()) {
                      chatScrollRef = el;
                    }
                  }}
                  class="xp-inset xp-chat-scroll flex-1 overflow-y-auto p-2.5 leading-relaxed"
                  data-testid={`chat-log-${ch.id}`}
                >
                  <Show
                    when={(ws.messagesByChannel()[ch.id]?.length ?? 0) > 0}
                    fallback={
                      <div class="text-[11px] italic text-[#666]">
                        No messages in {ch.name} yet. Type a message or /help for commands.
                      </div>
                    }
                  >
                    <For each={ws.messagesByChannel()[ch.id] ?? []}>
                      {(msg) => (
                        <div class="xp-chat-msg mb-1 wrap-break-word">
                          <span class="mr-1.5 text-[10px] text-[#777]">
                            ({formatTime(msg.timestampMs)})
                          </span>
                          <span class={senderClass(msg)}>{msg.senderName}:</span>{' '}
                          <span class="whitespace-pre-wrap">{msg.text}</span>
                        </div>
                      )}
                    </For>
                  </Show>
                </div>
              </TabsContent>
            )}
          </For>
        </Tabs>

        {/* Quick-Action Bar & Compose Box */}
        <div class="flex flex-col gap-2 border-t border-[#aca899] bg-[#ece9d8] p-2">
          <div class="flex flex-wrap items-center gap-1.5">
            <Show
              when={!ws.self()?.inGame}
              fallback={
                <Button
                  onClick={() => ws.sendChat(activeChannelId(), '/leave')}
                  class="px-2 py-0.5 text-[11px]"
                >
                  /leave
                </Button>
              }
            >
              <Button
                variant="primary"
                onClick={() => ws.sendChat(activeChannelId(), '/join')}
                class="px-2 py-0.5 text-[11px]"
                data-testid="quick-join-btn"
              >
                /join
              </Button>
            </Show>

            <Show when={ws.game()?.phase === 'lobby' && (ws.game()?.players.length ?? 0) >= 2}>
              <Button
                variant="primary"
                onClick={() => ws.sendChat(activeChannelId(), '/start')}
                class="px-2 py-0.5 text-[11px]"
                data-testid="quick-start-btn"
              >
                /start
              </Button>
            </Show>

            <Button
              onClick={() => ws.sendChat(activeChannelId(), '/players')}
              class="px-2 py-0.5 text-[11px]"
            >
              /players
            </Button>
            <Button
              onClick={() => ws.sendChat(activeChannelId(), '/votes')}
              class="px-2 py-0.5 text-[11px]"
            >
              /votes
            </Button>
            <Button
              onClick={() => ws.sendChat(activeChannelId(), '/role')}
              class="px-2 py-0.5 text-[11px]"
            >
              /role
            </Button>
            <Button
              onClick={() => ws.sendChat(activeChannelId(), '/help')}
              class="px-2 py-0.5 text-[11px]"
            >
              /help
            </Button>
          </div>

          <Show when={ws.lastError()}>
            {(err) => (
              <div class="rounded-sm border border-red-400 bg-red-50 px-2 py-1 text-[11px] text-red-700">
                {err()}
              </div>
            )}
          </Show>

          <form class="flex gap-2" onSubmit={handleSend}>
            <input
              type="text"
              class="xp-input flex-1"
              placeholder={
                activeChannel()?.canWrite === false
                  ? 'Read-only channel'
                  : `Message #${activeChannel()?.name ?? 'Town'} or type /command...`
              }
              disabled={activeChannel()?.canWrite === false}
              value={draft()}
              onInput={(e) => setDraft(e.currentTarget.value)}
              data-testid="chat-input"
            />
            <Button
              type="submit"
              variant="primary"
              disabled={activeChannel()?.canWrite === false || draft().trim().length === 0}
              data-testid="chat-send-btn"
            >
              Send
            </Button>
          </form>
        </div>
      </main>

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
