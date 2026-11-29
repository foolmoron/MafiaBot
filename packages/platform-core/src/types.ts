export type PlatformId = 'discord' | 'forum' | 'ws' | (string & {});

export type PlatformUserId = string;
export type PlatformChannelId = string;

export interface PlatformUser {
  readonly id: PlatformUserId;
  readonly displayName: string;
}
