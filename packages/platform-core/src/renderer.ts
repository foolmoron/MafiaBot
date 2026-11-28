import type { PlatformUserId } from './types.js';

export type RenderInline =
  | { readonly type: 'text'; readonly text: string }
  | { readonly type: 'bold'; readonly text: string }
  | { readonly type: 'italic'; readonly text: string }
  | { readonly type: 'code'; readonly text: string }
  | { readonly type: 'mention'; readonly playerId: PlatformUserId }
  | { readonly type: 'lineBreak' };

export type RenderBlock =
  | { readonly type: 'heading'; readonly level: 1 | 2 | 3; readonly text: string }
  | { readonly type: 'paragraph'; readonly inlines: readonly RenderInline[] }
  | { readonly type: 'list'; readonly items: readonly (readonly RenderInline[])[] }
  | { readonly type: 'divider' };

export interface RenderedMessage {
  readonly content: string;
}

export interface BlockRenderer<TOutput = RenderedMessage> {
  render(blocks: readonly RenderBlock[]): TOutput;
}
