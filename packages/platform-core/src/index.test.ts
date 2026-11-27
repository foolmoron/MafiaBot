import { describe, expect, it } from 'vitest';
import type { IncomingCommand } from './index.js';

describe('platform-core types', () => {
  it('represents a normalized incoming command', () => {
    const cmd: IncomingCommand = {
      platform: 'discord',
      channelId: 'ch-1',
      userId: 'u-1',
      name: 'start',
    };
    expect(cmd.platform).toBe('discord');
  });
});
