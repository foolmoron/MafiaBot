import type {
  FeedbackAttachment,
  FeedbackReceipt,
  PublicGameView,
  SelfPlayerView,
} from '@mafiabot/platform-core';
import { Show, createSignal, type JSX } from 'solid-js';
import type { WebFeedbackInput } from '../lib/web-adapter.js';
import { Button } from './ui/button.js';
import { XpDialog } from './ui/dialog.js';

export interface FeedbackDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly roomCode: string;
  readonly channelId: string;
  readonly game: PublicGameView | null;
  readonly self: SelfPlayerView | null;
  readonly onSubmitFeedback: (input: WebFeedbackInput) => Promise<FeedbackReceipt>;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener(
      'load',
      () => {
        if (typeof reader.result === 'string') {
          resolve(reader.result);
        } else {
          reject(new Error('Failed to read screenshot file'));
        }
      },
      { once: true },
    );
    reader.addEventListener('error', () => reject(new Error('Failed to read screenshot file')), {
      once: true,
    });
    reader.readAsDataURL(file);
  });
}

export function FeedbackDialog(props: FeedbackDialogProps): JSX.Element {
  const [description, setDescription] = createSignal('');
  const [screenshot, setScreenshot] = createSignal<FeedbackAttachment | null>(null);
  const [submitting, setSubmitting] = createSignal(false);
  const [receipt, setReceipt] = createSignal<FeedbackReceipt | null>(null);

  const handleFileChange = async (input: HTMLInputElement) => {
    const file = input.files?.[0];
    if (!file) {
      setScreenshot(null);
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setScreenshot({
        filename: file.name,
        contentType: file.type || 'image/png',
        dataUrl,
        sizeBytes: file.size,
      });
    } catch {
      setScreenshot(null);
      setReceipt({
        accepted: false,
        message: 'Could not read screenshot file.',
      });
    }
  };

  const handleSubmit = async (e: Event) => {
    e.preventDefault();
    const trimmed = description().trim();
    if (!trimmed || submitting()) {
      return;
    }
    setSubmitting(true);
    setReceipt(null);
    try {
      const result = await props.onSubmitFeedback({
        description: trimmed,
        screenshot: screenshot(),
        roomId: props.roomCode,
        channelId: props.channelId,
        game: props.game,
        self: props.self,
      });
      setReceipt(result);
      if (result.accepted) {
        setDescription('');
        setScreenshot(null);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <XpDialog open={props.open} onOpenChange={props.onOpenChange} title="Send Feedback">
      <form class="flex flex-col gap-3" onSubmit={(e) => void handleSubmit(e)}>
        <p class="text-xs text-gray-700">
          Room <strong>{props.roomCode}</strong> · Version{' '}
          <code>{props.game?.version ?? 'dev'}</code>
        </p>

        <label class="flex flex-col gap-1">
          <span class="font-bold">What happened?</span>
          <textarea
            class="xp-input min-h-24 resize-y"
            placeholder="Describe the bug or feedback..."
            maxLength={4000}
            value={description()}
            onInput={(e) => setDescription(e.currentTarget.value)}
            data-testid="feedback-description"
          />
        </label>

        <label class="flex flex-col gap-1">
          <span class="font-bold">Screenshot (optional)</span>
          <input
            type="file"
            accept="image/*"
            class="text-xs"
            onChange={(e) => void handleFileChange(e.currentTarget)}
            data-testid="feedback-screenshot"
          />
        </label>

        <Show when={receipt()}>
          {(r) => (
            <div
              class={`rounded-sm border p-2 text-xs ${
                r().accepted
                  ? 'border-green-600 bg-green-50 text-green-900'
                  : 'border-red-600 bg-red-50 text-red-900'
              }`}
              data-testid="feedback-receipt"
            >
              {r().message}
            </div>
          )}
        </Show>

        <div class="flex justify-end gap-2">
          <Button type="button" onClick={() => props.onOpenChange(false)}>
            Close
          </Button>
          <Button
            type="submit"
            variant="primary"
            disabled={submitting() || description().trim().length === 0}
            data-testid="feedback-submit"
          >
            {submitting() ? 'Sending...' : 'Submit Feedback'}
          </Button>
        </div>
      </form>
    </XpDialog>
  );
}
