import type { ChannelView, PublicGameView, SelfPlayerView } from '@mafiabot/platform-core';
import { createMemo, For, Show, type JSX } from 'solid-js';
import { computeVoteCounts } from '../lib/room-store.js';
import { Button } from './ui/button.js';

export interface BuddyListSidebarProps {
  readonly roomCode: string;
  readonly channels: readonly ChannelView[];
  readonly activeChannelId: string;
  readonly unreadByChannel: Readonly<Record<string, number>>;
  readonly game: PublicGameView | null;
  readonly self: SelfPlayerView | null;
  readonly onSelectChannel: (channelId: string) => void;
  readonly onOpenShare: () => void;
}

export function BuddyListSidebar(props: BuddyListSidebarProps): JSX.Element {
  const voteCounts = createMemo(() => computeVoteCounts(props.game));

  return (
    <aside
      class="xp-window w-full shrink-0 md:w-60"
      aria-label="Buddy List"
      data-testid="buddy-list"
    >
      <div class="xp-titlebar">
        <span>Buddy List — {props.roomCode}</span>
        <Button
          onClick={() => props.onOpenShare()}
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
          <For each={props.channels}>
            {(ch) => {
              const unread = () => props.unreadByChannel[ch.id] ?? 0;
              return (
                <button
                  type="button"
                  class={`flex items-center justify-between rounded-sm px-2 py-1 text-left text-xs ${
                    props.activeChannelId === ch.id
                      ? 'bg-[#316ac5] font-bold text-white'
                      : 'hover:bg-[#ece9d8]'
                  }`}
                  onClick={() => props.onSelectChannel(ch.id)}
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
            Players ({props.game?.players.length ?? 0})
          </div>
          <Show
            when={(props.game?.players.length ?? 0) > 0}
            fallback={
              <div class="py-1 text-[11px] italic text-[#666]">
                No players yet. Type /join to enter.
              </div>
            }
          >
            <For each={props.game?.players ?? []}>
              {(player) => {
                const votes = () => voteCounts().get(player.id) ?? 0;
                return (
                  <div
                    class="flex items-center justify-between gap-1 text-xs"
                    data-testid={`player-row-${player.name}`}
                  >
                    <span class="flex items-center gap-1.5 truncate">
                      <span
                        class={`inline-block size-2 rounded-full ${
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

        <Show when={props.self?.roleId}>
          <div class="xp-outset p-2 text-[11px]" data-testid="self-role-card">
            <div class="font-bold text-[#003c74]">Your Role</div>
            <div>
              <span class="font-bold capitalize">{props.self?.roleId}</span>{' '}
              <span class="text-[#555]">({props.self?.factionId})</span>
            </div>
          </div>
        </Show>
      </div>
    </aside>
  );
}
