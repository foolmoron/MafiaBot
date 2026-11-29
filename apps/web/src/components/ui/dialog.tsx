import { Dialog as KobalteDialog } from '@kobalte/core/dialog';
import type { JSX } from 'solid-js';

export interface XpDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly title: string;
  readonly children: JSX.Element;
}

export function XpDialog(props: XpDialogProps): JSX.Element {
  return (
    <KobalteDialog open={props.open} onOpenChange={props.onOpenChange}>
      <KobalteDialog.Portal>
        <KobalteDialog.Overlay class="xp-dialog-overlay" />
        <KobalteDialog.Content class="xp-dialog-content xp-window">
          <div class="xp-titlebar">
            <KobalteDialog.Title class="m-0 text-xs font-bold">{props.title}</KobalteDialog.Title>
            <KobalteDialog.CloseButton
              class="xp-btn xp-btn-danger px-2 py-0.5 text-[11px] leading-none"
              data-testid="dialog-close-btn"
            >
              X
            </KobalteDialog.CloseButton>
          </div>
          <div class="p-3">{props.children}</div>
        </KobalteDialog.Content>
      </KobalteDialog.Portal>
    </KobalteDialog>
  );
}
