import { describe, expect, it } from 'vitest';
import type { ChannelPermissions, InputEvent, RenderBlock } from './index.js';

describe('platform-core primitives', () => {
  it('models normalized InputEvent with timestampMs', () => {
    const event: InputEvent = {
      type: 'vote.cast',
      platform: 'discord',
      channelId: 'ch-1',
      userId: 'u-1',
      userName: 'Alice',
      targetId: 'u-2',
      timestampMs: 123456,
    };
    expect(event.type).toBe('vote.cast');
    expect(event.targetId).toBe('u-2');
  });

  it('models read and post channel permissions', () => {
    const perms: ChannelPermissions = { read: true, post: false };
    expect(perms.read).toBe(true);
    expect(perms.post).toBe(false);
  });

  it('models semantic render blocks', () => {
    const blocks: readonly RenderBlock[] = [
      { type: 'heading', level: 2, text: 'Day 1' },
      { type: 'paragraph', inlines: [{ type: 'mention', playerId: 'u-1' }] },
    ];
    expect(blocks).toHaveLength(2);
  });
});
