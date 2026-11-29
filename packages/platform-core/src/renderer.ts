import { z } from 'zod';
import type { PlatformUserId } from './types.js';

export const renderInlineSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('text'), text: z.string() }),
  z.object({ type: z.literal('bold'), text: z.string() }),
  z.object({ type: z.literal('italic'), text: z.string() }),
  z.object({ type: z.literal('code'), text: z.string() }),
  z.object({ type: z.literal('mention'), playerId: z.string() }),
  z.object({ type: z.literal('lineBreak') }),
]);

export type RenderInline =
  | { readonly type: 'text'; readonly text: string }
  | { readonly type: 'bold'; readonly text: string }
  | { readonly type: 'italic'; readonly text: string }
  | { readonly type: 'code'; readonly text: string }
  | { readonly type: 'mention'; readonly playerId: PlatformUserId }
  | { readonly type: 'lineBreak' };

export const renderBlockSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('heading'),
    level: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    text: z.string(),
  }),
  z.object({ type: z.literal('paragraph'), inlines: z.array(renderInlineSchema) }),
  z.object({ type: z.literal('list'), items: z.array(z.array(renderInlineSchema)) }),
  z.object({ type: z.literal('divider') }),
]);

export type RenderBlock =
  | { readonly type: 'heading'; readonly level: 1 | 2 | 3; readonly text: string }
  | { readonly type: 'paragraph'; readonly inlines: readonly RenderInline[] }
  | { readonly type: 'list'; readonly items: readonly (readonly RenderInline[])[] }
  | { readonly type: 'divider' };

export interface RenderedMessage {
  readonly content: string;
  readonly blocks?: readonly RenderBlock[];
}

export interface BlockRenderer<TOutput = RenderedMessage> {
  render(blocks: readonly RenderBlock[]): TOutput;
}

export function createPlainTextRenderer(
  resolveMention?: (playerId: PlatformUserId) => string,
): BlockRenderer {
  const renderInline = (inline: RenderInline, lineBreak: string): string => {
    switch (inline.type) {
      case 'text':
      case 'bold':
      case 'italic':
      case 'code':
        return inline.text;
      case 'mention':
        return `@${resolveMention ? resolveMention(inline.playerId) : inline.playerId}`;
      case 'lineBreak':
        return lineBreak;
    }
  };

  return {
    render(blocks: readonly RenderBlock[]): RenderedMessage {
      const lines: string[] = [];
      for (const block of blocks) {
        switch (block.type) {
          case 'heading':
            lines.push(block.text);
            break;
          case 'paragraph':
            lines.push(block.inlines.map((inline) => renderInline(inline, '\n')).join(''));
            break;
          case 'list':
            for (const item of block.items) {
              lines.push(`• ${item.map((inline) => renderInline(inline, ' ')).join('')}`);
            }
            break;
          case 'divider':
            lines.push('---');
            break;
        }
      }
      return {
        content: lines.join('\n').trim() || '(announcement)',
        blocks,
      };
    },
  };
}
