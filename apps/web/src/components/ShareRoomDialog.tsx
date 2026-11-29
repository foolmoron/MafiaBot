import QRCode from 'qrcode';
import { createEffect, createSignal, Show, type JSX } from 'solid-js';
import { Button } from './ui/button.js';
import { XpDialog } from './ui/dialog.js';

export interface ShareRoomDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly roomCode: string;
}

export function ShareRoomDialog(props: ShareRoomDialogProps): JSX.Element {
  const [qrDataUrl, setQrDataUrl] = createSignal<string>('');
  const [copied, setCopied] = createSignal(false);

  const shareUrl = () => `${window.location.origin}/room/${props.roomCode}`;

  createEffect(() => {
    if (!props.open) {
      return;
    }
    const url = shareUrl();
    void QRCode.toDataURL(url, { width: 200, margin: 1 }).then((dataUrl) => {
      setQrDataUrl(dataUrl);
    });
  });

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <XpDialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={`Invite to Room ${props.roomCode}`}
    >
      <div class="flex flex-col items-center gap-3">
        <div class="text-center">
          <div class="text-[11px] uppercase tracking-wider text-[#555]">Room Code</div>
          <div
            class="font-mono text-2xl font-bold tracking-[0.25em] text-[#0054e3]"
            data-testid="share-room-code"
          >
            {props.roomCode}
          </div>
        </div>

        <Show when={qrDataUrl()}>
          {(src) => (
            <div class="xp-inset p-2">
              <img
                src={src()}
                alt={`QR code for room ${props.roomCode}`}
                width="180"
                height="180"
                decoding="async"
                class="h-[180px] w-[180px]"
              />
            </div>
          )}
        </Show>

        <div class="flex w-full items-center gap-2">
          <input
            type="text"
            readOnly
            value={shareUrl()}
            class="xp-input flex-1 font-mono text-[11px]"
            aria-label="Room invite link"
          />
          <Button variant="primary" onClick={() => void handleCopy()}>
            {copied() ? 'Copied!' : 'Copy'}
          </Button>
        </div>
      </div>
    </XpDialog>
  );
}
