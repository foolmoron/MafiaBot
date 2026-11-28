import type {
  BlockRenderer,
  RenderBlock,
  RenderedMessage,
  RenderInline,
} from '@mafiabot/platform-core';

function renderInline(node: RenderInline): string {
  switch (node.type) {
    case 'text':
      return node.text;
    case 'bold':
      return `**${node.text}**`;
    case 'italic':
      return `*${node.text}*`;
    case 'code':
      return `\`${node.text}\``;
    case 'mention':
      return `<@${node.playerId}>`;
    case 'lineBreak':
      return '\n';
  }
  return '';
}

function renderBlock(block: RenderBlock): string {
  switch (block.type) {
    case 'heading':
      return `${'#'.repeat(block.level)} ${block.text}`;
    case 'paragraph':
      return block.inlines.map(renderInline).join('');
    case 'list':
      return block.items.map((item) => `- ${item.map(renderInline).join('')}`).join('\n');
    case 'divider':
      return '---';
  }
  return '';
}

export function createDiscordRenderer(): BlockRenderer {
  return {
    render(blocks: readonly RenderBlock[]): RenderedMessage {
      return {
        content: blocks.map(renderBlock).join('\n'),
      };
    },
  };
}
