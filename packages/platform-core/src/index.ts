export type PlatformId = 'discord' | (string & {});

export interface IncomingCommand {
  readonly platform: PlatformId;
  readonly channelId: string;
  readonly userId: string;
  readonly name: string;
}

export interface ChatPlatformAdapter {
  readonly platform: PlatformId;
  handleRequest(request: Request): Promise<Response>;
}

export * from './telemetry.js';
