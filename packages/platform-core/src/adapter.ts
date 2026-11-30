import type { ChannelService } from './channel';
import type { PlatformFeedbackTool } from './feedback';
import type { InputDispatcher } from './input';
import type { BlockRenderer } from './renderer';
import type { PlatformId } from './types';

export interface ChatPlatformAdapter {
  readonly platform: PlatformId;
  readonly channels: ChannelService;
  readonly renderer: BlockRenderer;
  readonly feedback: PlatformFeedbackTool;
  handleIncoming(request: Request, dispatch: InputDispatcher): Promise<Response>;
}
