import type { ChannelService } from './channel.js';
import type { PlatformFeedbackTool } from './feedback.js';
import type { InputDispatcher } from './input.js';
import type { BlockRenderer } from './renderer.js';
import type { PlatformId } from './types.js';

export interface ChatPlatformAdapter {
  readonly platform: PlatformId;
  readonly channels: ChannelService;
  readonly renderer: BlockRenderer;
  readonly feedback: PlatformFeedbackTool;
  handleIncoming(request: Request, dispatch: InputDispatcher): Promise<Response>;
}
