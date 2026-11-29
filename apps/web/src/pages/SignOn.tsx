import { createRoomResponseSchema } from '@mafiabot/platform-core';
import { useNavigate } from '@solidjs/router';
import { createSignal, Show, type JSX } from 'solid-js';
import { Button } from '../components/ui/button.js';
import { getStoredScreenName, setStoredScreenName } from '../lib/session.js';

export function SignOn(): JSX.Element {
  const navigate = useNavigate();
  const [screenName, setScreenName] = createSignal(getStoredScreenName());
  const [roomCode, setRoomCode] = createSignal('');
  const [error, setError] = createSignal<string | null>(null);
  const [creating, setCreating] = createSignal(false);

  const validateName = (): string | null => {
    const trimmed = screenName().trim();
    if (!trimmed) {
      setError('Enter a Screen Name first.');
      return null;
    }
    setStoredScreenName(trimmed);
    setError(null);
    return trimmed;
  };

  const handleCreateRoom = async () => {
    if (!validateName()) {
      return;
    }
    setCreating(true);
    try {
      const res = await fetch('/rooms', { method: 'POST' });
      if (!res.ok) {
        setError('Could not create room. Try again.');
        return;
      }
      const parsed = createRoomResponseSchema.safeParse(await res.json());
      if (!parsed.success) {
        setError('Unexpected response from server.');
        return;
      }
      navigate(`/room/${parsed.data.roomId}`);
    } catch {
      setError('Network error creating room.');
    } finally {
      setCreating(false);
    }
  };

  const handleJoinRoom = (e: Event) => {
    e.preventDefault();
    if (!validateName()) {
      return;
    }
    const code = roomCode().trim().toUpperCase();
    if (!code) {
      setError('Enter a room code to join.');
      return;
    }
    navigate(`/room/${encodeURIComponent(code)}`);
  };

  return (
    <main class="flex min-h-screen items-center justify-center p-4">
      <section class="xp-window w-full max-w-90" aria-label="MafiaBot Sign On">
        <div class="xp-titlebar">
          <span>MafiaBot — Sign On</span>
        </div>

        <div class="flex flex-col gap-3 p-4">
          <div class="flex items-center gap-3 rounded-sm bg-linear-to-b from-[#0054e3] to-[#245edb] p-3 text-white shadow-inner">
            <div class="flex size-11  shrink-0 items-center justify-center rounded-full bg-[#ffd400] text-lg font-black text-[#111] shadow-sm">
              M
            </div>
            <div>
              <div class="text-sm/tight font-bold ">MafiaBot Messenger</div>
              <div class="text-[11px] text-blue-100">Instant Mafia over WebSockets</div>
            </div>
          </div>

          <label class="flex flex-col gap-1">
            <span class="font-bold text-[#222]">Screen Name</span>
            <input
              type="text"
              class="xp-input"
              placeholder="e.g. SydneyAWeb"
              maxLength={32}
              value={screenName()}
              onInput={(e) => setScreenName(e.currentTarget.value)}
              data-testid="signon-name-input"
            />
          </label>

          <Show when={error()}>
            {(msg) => (
              <div class="rounded-sm border border-red-400 bg-red-50 px-2 py-1 text-[11px] text-red-700">
                {msg()}
              </div>
            )}
          </Show>

          <div class="flex flex-col gap-2 pt-1">
            <Button
              variant="primary"
              disabled={creating()}
              onClick={() => void handleCreateRoom()}
              data-testid="create-room-btn"
            >
              {creating() ? 'Creating Room...' : 'Create New Room'}
            </Button>

            <div class="my-1 flex items-center gap-2 text-[11px] text-[#666]">
              <span class="h-px flex-1 bg-[#c5c0ad]" />
              <span>or join with code</span>
              <span class="h-px flex-1 bg-[#c5c0ad]" />
            </div>

            <form class="flex gap-2" onSubmit={handleJoinRoom}>
              <input
                type="text"
                class="xp-input flex-1 font-mono uppercase"
                placeholder="ABCD"
                maxLength={12}
                value={roomCode()}
                onInput={(e) => setRoomCode(e.currentTarget.value.toUpperCase())}
                data-testid="join-code-input"
              />
              <Button type="submit" data-testid="join-room-btn">
                Join Room
              </Button>
            </form>
          </div>
        </div>
      </section>
    </main>
  );
}
