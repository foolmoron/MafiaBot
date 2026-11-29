import type {
  ChannelView,
  ChatMessageView,
  InputCommand,
  PublicGameView,
  SelfPlayerView,
} from '@mafiabot/platform-core';
import { createEffect, createMemo, createSignal, For, onCleanup, Show, type JSX } from 'solid-js';
import type { ConnectionStatus } from '../lib/room-store.js';
import { Button } from './ui/button.js';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs.js';

export interface ChatWindowProps {
  readonly screenName: string;
  readonly status: ConnectionStatus;
  readonly self: SelfPlayerView | null;
  readonly game: PublicGameView | null;
  readonly channels: readonly ChannelView[];
  readonly activeChannelId: string;
  readonly messagesByChannel: Readonly<Record<string, readonly ChatMessageView[]>>;
  readonly unreadByChannel: Readonly<Record<string, number>>;
  readonly lastError: string | null;
  readonly onSelectChannel: (channelId: string) => void;
  readonly onSendChat: (channelId: string, text: string) => void;
  readonly onSendCommand: (channelId: string, command: InputCommand) => void;
  readonly onLeaveRoom: () => void;
}

function formatTime(timestampMs: number): string {
  const date = new Date(timestampMs);
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function ChatWindow(props: ChatWindowProps): JSX.Element {
  const [draft, setDraft] = createSignal('');
  const scrollRefs = new Map<string, HTMLDivElement>();

  const activeChannel = createMemo(() =>
    props.channels.find((ch) => ch.id === props.activeChannelId),
  );

  const activeMessages = createMemo<readonly ChatMessageView[]>(
    () => props.messagesByChannel[props.activeChannelId] ?? [],
  );

  const aliveCount = () => props.game?.players.filter((p) => p.alive).length ?? 0;

  createEffect(() => {
    const channelId = props.activeChannelId;
    const count = activeMessages().length;
    const el = scrollRefs.get(channelId);
    if (count > 0 && el) {
      window.requestAnimationFrame(() => {
        el.scrollTop = el.scrollHeight;
      });
    }
  });

  const handleSend = (e?: Event) => {
    e?.preventDefault();
    const text = draft().trim();
    if (!text) {
      return;
    }
    props.onSendChat(props.activeChannelId, text);
    setDraft('');
  };

  const senderClass = (msg: ChatMessageView): string => {
    if (msg.senderKind === 'bot') {
      return 'font-bold text-[#6b21a8]';
    }
    if (msg.senderKind === 'system') {
      return 'font-bold text-[#0f766e]';
    }
    if (msg.senderId === props.self?.id) {
      return 'font-bold text-[#0000cc]';
    }
    return 'font-bold text-[#cc0000]';
  };

  return (
    <main class="xp-window flex-1" aria-label="Instant Message">
      <div class="xp-titlebar">
        <span>
          {props.screenName || 'Guest'} : {activeChannel()?.name ?? 'Town'} — Instant Message
        </span>
        <Button
          variant="danger"
          onClick={() => props.onLeaveRoom()}
          class="px-2 py-0.5 text-[11px]"
        >
          Sign Off
        </Button>
      </div>

      {/* Status Bar */}
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-[#aca899] bg-[#f6f4ec] px-3 py-1 text-[11px]">
        <div class="flex items-center gap-3">
          <span>
            <strong>Phase:</strong>{' '}
            <span data-testid="game-phase">{props.game?.phase ?? 'lobby'}</span>
          </span>
          <Show when={(props.game?.day ?? 0) > 0}>
            <span>
              <strong>Day:</strong> {props.game?.day}
            </span>
          </Show>
          <span>
            <strong>Alive:</strong> {aliveCount()}
          </span>
        </div>
        <span
          class={
            props.status === 'connected' ? 'font-bold text-green-700' : 'font-bold text-amber-700'
          }
          data-testid="connection-status"
        >
          {props.status}
        </span>
      </div>

      {/* Channel Tabs */}
      <Tabs
        value={props.activeChannelId}
        onChange={(id) => props.onSelectChannel(id)}
        class="flex min-h-0 flex-1 flex-col"
      >
        <TabsList>
          <For each={props.channels}>
            {(ch) => {
              const unread = () => props.unreadByChannel[ch.id] ?? 0;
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

        <For each={props.channels}>
          {(ch) => (
            <TabsContent value={ch.id} class="flex min-h-0 flex-1 flex-col p-2">
              <div
                ref={(el) => {
                  scrollRefs.set(ch.id, el);
                  window.requestAnimationFrame(() => {
                    el.scrollTop = el.scrollHeight;
                  });
                  onCleanup(() => {
                    if (scrollRefs.get(ch.id) === el) {
                      scrollRefs.delete(ch.id);
                    }
                  });
                }}
                class="xp-inset xp-chat-scroll flex-1 overflow-y-auto p-2.5 leading-relaxed"
                data-testid={`chat-log-${ch.id}`}
              >
                <Show
                  when={(props.messagesByChannel[ch.id]?.length ?? 0) > 0}
                  fallback={
                    <div class="text-[11px] italic text-[#666]">
                      No messages in {ch.name} yet. Type a message or /help for commands.
                    </div>
                  }
                >
                  <For each={props.messagesByChannel[ch.id] ?? []}>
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
            when={!props.self?.inGame}
            fallback={
              <Button
                onClick={() => props.onSendCommand(props.activeChannelId, { type: 'player.leave' })}
                class="px-2 py-0.5 text-[11px]"
              >
                /leave
              </Button>
            }
          >
            <Button
              variant="primary"
              onClick={() => props.onSendCommand(props.activeChannelId, { type: 'player.join' })}
              class="px-2 py-0.5 text-[11px]"
              data-testid="quick-join-btn"
            >
              /join
            </Button>
          </Show>

          <Show when={props.game?.phase === 'lobby' && props.game.players.length >= 2}>
            <Button
              variant="primary"
              onClick={() => props.onSendCommand(props.activeChannelId, { type: 'game.start' })}
              class="px-2 py-0.5 text-[11px]"
              data-testid="quick-start-btn"
            >
              /start
            </Button>
          </Show>

          <Button
            onClick={() => props.onSendCommand(props.activeChannelId, { type: 'info.players' })}
            class="px-2 py-0.5 text-[11px]"
          >
            /players
          </Button>
          <Button
            onClick={() => props.onSendCommand(props.activeChannelId, { type: 'info.votes' })}
            class="px-2 py-0.5 text-[11px]"
          >
            /votes
          </Button>
          <Button
            onClick={() => props.onSendCommand(props.activeChannelId, { type: 'info.role' })}
            class="px-2 py-0.5 text-[11px]"
          >
            /role
          </Button>
          <Button
            onClick={() => props.onSendCommand(props.activeChannelId, { type: 'info.help' })}
            class="px-2 py-0.5 text-[11px]"
          >
            /help
          </Button>
        </div>

        <Show when={props.lastError}>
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
  );
}
